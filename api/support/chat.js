const crypto = require('crypto');
const { json, currentUser, supa, SUPABASE_URL } = require('../_supabase');
const { consumeAiRateLimit, requestIp } = require('../_ai-rate-limit');
const { mapShopMoreCategory } = require('../../lib/suppliers/shopmore-categories');
const { normalizeSupportAttachments, validSupportAttachmentPath } = require('../../lib/support/attachments');
const { listSupportAttachmentPaths, removeSupportAttachmentPaths } = require('../../lib/support/storage');
function hash(value) { return crypto.createHash('sha256').update(String(value)).digest('hex'); }
function parseBody(req) { return typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {}); }
function normalizePhone(value) { return String(value || '').replace(/\D/g, ''); }
function samePhone(a,b) { const x=normalizePhone(a), y=normalizePhone(b); return x.length>=10 && y.length>=10 && x.slice(-10)===y.slice(-10); }
async function loadConversation(id, auth, guestToken) {
  const base = '/rest/v1/support_conversations?id=eq.' + encodeURIComponent(id) + '&select=*';
  if (auth) {
    const own = await supa(base + '&user_id=eq.' + encodeURIComponent(auth.user.id) + '&limit=1', {}, true);
    if (!own.ok) throw new Error('Could not verify this conversation');
    const row = (await own.json())[0]; if (row) return row;
  }
  if (guestToken) {
    const guest = await supa(base + '&guest_access_hash=eq.' + encodeURIComponent(hash(guestToken)) + '&limit=1', {}, true);
    if (!guest.ok) throw new Error('Could not verify this conversation');
    return (await guest.json())[0] || null;
  }
  return null;
}
async function saveMessage(conversationId, senderType, senderId, body, attachments) {
  const r = await supa('/rest/v1/support_messages', { method:'POST', headers:{Prefer:'return=representation'}, body:JSON.stringify({
    conversation_id:conversationId, sender_type:senderType, sender_id:senderId || null,
    body:String(body || '').slice(0,8000), attachments:Array.isArray(attachments)?attachments.slice(0,6):[]
  }) }, true);
  if (!r.ok) throw new Error('Could not save support message');
  const rows=await r.json(); return rows[0];
}
const PRODUCT_PAGE_SIZE=500;
const PRODUCT_CONTEXT_LIMIT=40;
const STOP_WORDS=new Set(['the','and','for','with','from','that','this','have','what','which','show','tell','about','product','products','item','items','shopmore','please','available','availability','price','prices','stock','cost','much','does','are','you','your','can','could','want','looking','find','search','need','some','all']);
function productTokens(value){
  return String(value||'').toLowerCase().split(/[^a-z0-9]+/).filter(word=>word.length>2&&!STOP_WORDS.has(word));
}
function rankProducts(products,message){
  const terms=[...new Set(productTokens(message))];
  if(!terms.length)return products.slice(0,PRODUCT_CONTEXT_LIMIT);
  return products.map((product,index)=>{
    const title=productTokens(product.title),category=productTokens(product.category),brand=productTokens(product.brand),description=productTokens(product.description);
    const score=terms.reduce((sum,term)=>{
      if(title.includes(term))return sum+8;
      if(brand.includes(term))return sum+6;
      if(category.includes(term))return sum+4;
      if(description.includes(term))return sum+1;
      return sum;
    },0);
    return {product,index,score};
  }).filter(item=>item.score>0).sort((a,b)=>b.score-a.score||a.index-b.index).slice(0,PRODUCT_CONTEXT_LIMIT).map(item=>item.product);
}
async function loadActiveProducts(){
  const all=[];
  for(let offset=0;offset<50000;offset+=PRODUCT_PAGE_SIZE){
    const response=await supa('/rest/v1/products?select=id,slug,title,category,brand,price,old_price,description,options,colors,image_url,images,stock&active=eq.true&seller_id=is.null&order=created_at.desc',{
      headers:{Range:offset+'-'+(offset+PRODUCT_PAGE_SIZE-1),'Range-Unit':'items'}
    },true);
    if(!response.ok)throw new Error('Could not load the ShopMore product catalogue');
    const page=await response.json();
    all.push(...page);
    if(page.length<PRODUCT_PAGE_SIZE)break;
  }
  return all;
}
async function contextFor(message, verifiedOrder) {
  const [productsResult, faqsR, settingsR] = await Promise.all([
    loadActiveProducts().then(products=>({ok:true,products})).catch(error=>({ok:false,error})),
    supa('/rest/v1/support_faqs?active=eq.true&select=question,answer,category&order=sort_order.asc&limit=40',{},true),
    supa('/rest/v1/support_settings?id=eq.1&select=assistant_name,system_instructions,whatsapp_number,support_email,business_hours,delivery_policy,returns_policy,payment_methods,ai_enabled&limit=1',{},true)
  ]);
  if(!productsResult.ok)console.warn('ShopMore assistant product catalogue unavailable:',productsResult.error.message);
  const allProducts=productsResult.ok?productsResult.products.map(product=>({...product,description:String(product.description||'').slice(0,500),category:mapShopMoreCategory(product.category,product.title,product.description)})):[];
  const categoryCounts={};
  allProducts.forEach(product=>{const category=String(product.category||'Other');categoryCounts[category]=(categoryCounts[category]||0)+1;});
  const products=rankProducts(allProducts,message);
  const faqs=faqsR.ok?await faqsR.json():[];
  const settings=settingsR.ok?(await settingsR.json())[0]||{}:{};
  return {products,productCatalogCount:allProducts.length,productCategoryCounts:categoryCounts,faqs,settings,verifiedOrder};
}
const PRODUCT_INTENT_PATTERN = /\b(?:products?|iphones?|ipads?|phones?|smartphones?|laptops?|computers?|tablets?|televisions?|tvs?|headphones?|earbuds?|blenders?|air\s*conditioners?|shoes?|bags?|watches?|cameras?|electronics?|furniture|appliances?|catalog(?:ue)?)\b|\b(?:show me|find me|looking for|recommend|compare|what do you (?:have|sell)|how much is|price of|in stock)\b/i;
function buildProductCards(message, answer, products) {
  const candidates = Array.isArray(products) ? products : [];
  if (!candidates.length) return [];
  const answerText = String(answer || '').toLowerCase();
  const named = candidates.filter(product => {
    const title = String(product && product.title || '').trim().toLowerCase();
    return title.length > 2 && answerText.includes(title);
  });
  if (!named.length && !PRODUCT_INTENT_PATTERN.test(String(message || ''))) return [];
  const selected = (named.length ? named : candidates).slice(0, 6);
  return selected.map(product => {
    const images = Array.isArray(product.images) ? product.images : [];
    const imageCandidates = images.concat([product.image_url || '']);
    const image = imageCandidates.find(value => {
      try {
        const url = new URL(String(value || ''));
        return url.protocol === 'https:' && !url.username && !url.password;
      } catch (_) { return false; }
    }) || '';
    return {
      type: 'shopmore_product',
      product: {
        id: String(product.id || ''),
        slug: String(product.slug || ''),
        title: String(product.title || 'ShopMore product').slice(0, 180),
        category: String(product.category || '').slice(0, 80),
        description: String(product.description || '').slice(0, 500),
        price: Math.max(0, Number(product.price) || 0),
        old_price: Math.max(0, Number(product.old_price) || 0),
        stock: Math.max(0, Number(product.stock) || 0),
        image_url: image
      }
    };
  }).filter(item => item.product.id && item.product.title);
}
function removeProductTitleLines(answer,attachments){
 const titles=(Array.isArray(attachments)?attachments:[]).filter(item=>item&&item.type==='shopmore_product'&&item.product&&item.product.title).map(item=>String(item.product.title).trim()).filter(Boolean);
 const lines=String(answer||'').split(/\r?\n/);
 const cleaned=lines.filter(line=>!titles.some(title=>line.toLowerCase().includes(title.toLowerCase())));
 const result=cleaned.join('\n').replace(/\n{3,}/g,'\n\n').trim();
 return result||(titles.length?'Here are some matching products:':String(answer||'').trim());
}
function fallback(message, context) {
  const text=String(message||'').toLowerCase(), order=context.verifiedOrder, settings=context.settings||{};
  if(order) return 'I found your order in the verified ShopMore order record. Its recorded status is "'+order.status+'", and its delivery status is "'+(order.delivery_status||'not_started')+'".'+(order.delivery_courier?' Courier: '+order.delivery_courier+'.':'')+(order.delivery_tracking_reference?' Delivery tracking reference: '+order.delivery_tracking_reference+'.':'')+(order.timeline?.length?' Recent status history: '+order.timeline.map(x=>x.to_status+' ('+x.changed_at+')').join('; ')+'.':'')+' I can connect you to our support team if you need more help.';
  const faqMatches=(context.faqs||[]).map(f=>{const words=String(f.question||'').toLowerCase().split(/[^a-z0-9]+/).filter(w=>w.length>3);return {faq:f,score:words.filter(w=>text.includes(w)).length}}).filter(x=>x.score>0).sort((a,b)=>b.score-a.score);
  if(faqMatches.length&&faqMatches[0].score>=2)return faqMatches[0].faq.answer;
  if(context.orderVerificationAttempted&&!order) return 'I could not verify that order with the details provided. Please check the order number and checkout phone, or sign in to the account used at checkout. I will not show unverified order details. You can also choose “Speak to a Human” for help.';
  if(/track|where.*order|order.*arriv|delivery.*status/.test(text)) return 'I can help track it. Please sign in to the ShopMore account used at checkout, then share your order number or tracking code. For privacy, I can only show order details after verifying ownership.';
  if(/refund|return|damaged|wrong item|cancel/.test(text)) return 'I can help with that. Please share your order number and a short description of the issue. Refunds and cancellations are reviewed by our support team; I cannot approve them automatically.';
  if(/how to place|place an order|how do i buy/.test(text)) return 'To place an order, open the product you want, choose any available size or colour, tap Add to Cart or Buy Now, then complete your delivery details and select an available payment method at checkout. If checkout shows an error, send me the exact message and I can help troubleshoot.';
  if(/product information|tell me about.*product/.test(text)) return context.products.length ? 'I found '+context.products.length+' matching active ShopMore listings. Here are the closest products:' : 'I could not find a matching active listing in the ShopMore catalogue. Please share the product name, category or link and I will check again.';
  if(/account problem|login problem|sign.?in|password|otp/.test(text)) return 'I can help with account access. Please describe the error you see. Never share your password or one-time verification code with anyone, including support.';
  if(/payment|checkout|card|flutterwave|pay/.test(text)) return 'For payment or checkout problems, please tell me the order number (if one was created), the payment method, and the error you saw. Please do not share your card number, PIN, CVV or OTP.';
  if(/delivery|shipping|dispatch/.test(text)) return settings.delivery_policy || 'Delivery information depends on the destination and order. Tell me your city/state or ask me to connect you to a support agent for confirmation.';
  if(PRODUCT_INTENT_PATTERN.test(text)||/product|price|stock|available|catalogue|catalog|what.*sell|what.*have/.test(text)) {
    const matches=context.products||[];
    if(matches.length) return 'I found '+matches.length+' matching active ShopMore listings. Here are the closest products:';
    if(context.productCatalogCount>0)return 'ShopMore currently has '+context.productCatalogCount+' active products, but I could not find a close match. Tell me a product name or category and I will search again.';
  }
  return 'Thanks for contacting SHOPMORE. I can help with orders, products, payments, delivery, returns and account access. You can choose one of the options below or select “Speak to a Human” and I’ll pass your issue to our support team.';
}
async function askAI(message, history, context) {
  const key=String(process.env.OPENAI_API_KEY||process.env.AI_API_KEY||'').trim();
  if(!key || context.settings.ai_enabled===false) return fallback(message,context);
  const base=String(process.env.OPENAI_BASE_URL||'https://api.openai.com/v1').replace(/\/$/,'');
  const model=String(process.env.OPENAI_MODEL||'gpt-4o-mini');
  const aiProducts=(context.products||[]).map(product=>({id:product.id,slug:product.slug,title:product.title,category:product.category,brand:product.brand,price:product.price,old_price:product.old_price,description:product.description,options:product.options,colors:product.colors,stock:product.stock}));
  const system=[
    'You are Kitty, the ShopMore AI shopping assistant for a Nigerian online marketplace. Introduce yourself as Kitty when appropriate. Be concise, warm and professional.',
    context.settings.system_instructions || '',
    'NON-NEGOTIABLE SAFETY RULES: Never invent an order status, tracking number, delivery date, stock quantity, policy, refund approval or payment result.',
    'Only state order facts present in VERIFIED_ORDER_CONTEXT. If it is absent, ask the customer to sign in and verify their order or escalate to a human.',
    'Use only the supplied live product, FAQ and policy context. If information is missing, say you cannot confirm it and offer human support.',
    'For product questions, use exact product titles from the live catalogue. Keep the text reply short because matching items will appear in product cards with photos, prices and cart buttons.',
    'Never request card numbers, CVV, PINs, passwords or one-time passcodes. Never claim to have performed an action you did not perform.',
    'VERIFIED_ORDER_CONTEXT: '+JSON.stringify(context.verifiedOrder||null),
    'LIVE_PRODUCT_CATALOG: '+JSON.stringify({totalActiveProducts:context.productCatalogCount,categoryCounts:context.productCategoryCounts,matchingProducts:aiProducts}),
    'Search matchingProducts for product questions. It is retrieved from the full active storefront catalogue for this customer message. If there are no matches, say you could not find a matching active listing and ask for a product name, category or link; do not invent products.',
    'STORE_CONTEXT: '+JSON.stringify({faqs:context.faqs,settings:context.settings})
  ].join('\n');
  const messages=[{role:'system',content:system},...(history||[]).slice(-8).map(m=>({role:m.sender_type==='customer'?'user':'assistant',content:m.body})),{role:'user',content:message}];
  const response=await fetch(base+'/chat/completions',{method:'POST',headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},body:JSON.stringify({model,messages,temperature:0.2,max_tokens:450})});
  if(!response.ok) throw new Error('AI service unavailable');
  const data=await response.json();
  const answer=data.choices?.[0]?.message?.content;
  if(typeof answer!=='string'||!answer.trim()) throw new Error('AI returned an empty response');
  return answer.trim().slice(0,5000);
}
module.exports=async function(req,res){
 if(req.method!=='POST')return json(res,405,{error:'Method not allowed'});
 try{
  const body=parseBody(req), ip=requestIp(req);
  let allowed;
  try { allowed=await consumeAiRateLimit({bucket:'support_chat',subject:ip,limit:25,windowSeconds:300}); }
  catch (_) { return json(res,503,{error:'Support chat is temporarily unavailable. Please try again shortly.'}); }
  if(!allowed)return json(res,429,{error:'You are sending messages too quickly. Please wait a moment.'});
  const auth=await currentUser(req);
  const action=String(body.action||'send');
  if(action==='resume'){
   if(!auth)return json(res,200,{conversationId:null,messages:[],authenticated:false});
   const latest=await supa('/rest/v1/support_conversations?user_id=eq.'+encodeURIComponent(auth.user.id)+'&status=neq.resolved&select=id,status&order=last_message_at.desc&limit=1',{},true);
   if(!latest.ok)throw new Error('Could not resume your support conversation');
   const conversation=(await latest.json())[0];
   if(!conversation)return json(res,200,{conversationId:null,messages:[]});
   const history=await supa('/rest/v1/support_messages?conversation_id=eq.'+encodeURIComponent(conversation.id)+'&is_internal=eq.false&select=id,sender_type,body,attachments,created_at,is_read,read_at&order=created_at.asc&limit=100',{},true);
   if(!history.ok)throw new Error('Could not load your support history');
   const messages=await history.json();
   const readUpdate=await supa('/rest/v1/support_messages?conversation_id=eq.'+encodeURIComponent(conversation.id)+'&sender_type=in.(admin,assistant)&is_internal=eq.false&is_read=eq.false',{method:'PATCH',headers:{Prefer:'return=minimal'},body:JSON.stringify({is_read:true,read_at:new Date().toISOString()})},true);
   if(!readUpdate.ok)console.warn('ShopMore could not update customer support read receipts:',readUpdate.status);
   return json(res,200,{conversationId:conversation.id,status:conversation.status,messages,authenticated:true});
  }
  if(action==='start'){
   const guestToken=auth?null:crypto.randomBytes(32).toString('hex');
   const r=await supa('/rest/v1/support_conversations',{method:'POST',headers:{Prefer:'return=representation'},body:JSON.stringify({
    user_id:auth?.user.id||null,guest_access_hash:guestToken?hash(guestToken):null,
    guest_name:String(body.name||auth?.user.user_metadata?.full_name||'').slice(0,120),
    guest_email:String(body.email||auth?.user.email||'').slice(0,254),
    subject:String(body.subject||'Customer support').slice(0,200),channel:'web'
   })},true);
   if(!r.ok)throw new Error('Could not start a support conversation');
   const conversation=(await r.json())[0];
   const settingsR=await supa('/rest/v1/support_settings?id=eq.1&select=welcome_message&limit=1',{},true);
   const settings=settingsR.ok?(await settingsR.json())[0]||{}:{};
   const welcome=settings.welcome_message||'Hello! 👋 I\'m Kitty, your ShopMore shopping assistant. I\'m here to help you find products, manage orders and answer your questions. What can I help you with today?';
   const first=await saveMessage(conversation.id,'assistant',null,welcome,[]);
   return json(res,201,{conversationId:conversation.id,guestToken,messages:[first],authenticated:!!auth});
  }
  const id=String(body.conversationId||'');
  if(!id)return json(res,400,{error:'Conversation ID is required'});
  const guestToken=String(body.guestToken||'');
  const conversation=await loadConversation(id,auth,guestToken);
  if(!conversation)return json(res,404,{error:'Conversation not found'});
  if(action==='history'){
   const r=await supa('/rest/v1/support_messages?conversation_id=eq.'+encodeURIComponent(id)+'&is_internal=eq.false&select=id,sender_type,body,attachments,created_at,is_read,read_at&order=created_at.asc&limit=100',{},true);
   if(!r.ok)throw new Error('Could not load conversation history');
   const messages=await r.json();
   const readUpdate=await supa('/rest/v1/support_messages?conversation_id=eq.'+encodeURIComponent(id)+'&sender_type=in.(admin,assistant)&is_internal=eq.false&is_read=eq.false',{method:'PATCH',headers:{Prefer:'return=minimal'},body:JSON.stringify({is_read:true,read_at:new Date().toISOString()})},true);
   if(!readUpdate.ok)console.warn('ShopMore could not update customer support read receipts:',readUpdate.status);
   return json(res,200,{messages,status:conversation.status});
  }
  if(action==='cleanup_unattached'){
   const requested=Array.isArray(body.attachments)?body.attachments:[];
   if(!requested.length)return json(res,200,{ok:true,removed:0,preserved:0});
   if(requested.length>6)return json(res,400,{error:'Too many attachments to clean up.'});
   const paths=[];
   for(const item of requested){
    const path=String(item&&item.path||'');
    const type=String(item&&item.type||'').toLowerCase();
    if(!validSupportAttachmentPath(id,path,type))return json(res,400,{error:'An attachment path is invalid.'});
    paths.push(path);
   }
   const referenced=new Set();
   for(let offset=0;;offset+=1000){
    const history=await supa('/rest/v1/support_messages?conversation_id=eq.'+encodeURIComponent(id)+'&select=attachments&order=id.asc&limit=1000&offset='+offset,{},true);
    if(!history.ok)throw new Error('Could not verify whether uploaded images were saved. No files were removed.');
    const rows=await history.json();
    if(!Array.isArray(rows))throw new Error('Could not verify saved attachments. No files were removed.');
    for(const row of rows){
     for(const attachment of Array.isArray(row.attachments)?row.attachments:[]){
      if(attachment&&typeof attachment.path==='string')referenced.add(attachment.path);
     }
    }
    if(rows.length<1000)break;
   }
   const removable=paths.filter(path=>!referenced.has(path));
   if(removable.length)await removeSupportAttachmentPaths(supa,removable);
   return json(res,200,{ok:true,removed:removable.length,preserved:paths.length-removable.length});
  }
  if(action==='clear'){
   // Enumerate and remove every object before deleting the conversation.
   // If listing or deletion fails, retain the thread so cleanup can be retried.
   const attachmentPaths=await listSupportAttachmentPaths(supa,id);
   await removeSupportAttachmentPaths(supa,attachmentPaths);
   const deleted=await supa('/rest/v1/support_conversations?id=eq.'+encodeURIComponent(id),{method:'DELETE'},true);
   if(!deleted.ok)throw new Error('Attachments were removed, but the conversation could not be cleared. Please try again.');
   return json(res,200,{ok:true});
  }
  if(action==='escalate'){
   const note=String(body.message||'The customer requested a human support agent.').slice(0,2000);
   await saveMessage(id,'customer',auth?.user.id,note,[]);
   const patch={status:'pending_support',priority:'high',updated_at:new Date().toISOString(),last_message_at:new Date().toISOString()};
   if(body.name)patch.guest_name=String(body.name).slice(0,120);
   if(body.orderNumber)patch.order_number=String(body.orderNumber).slice(0,120);
   let queueUpdatePending=false;
   try{
    const upd=await supa('/rest/v1/support_conversations?id=eq.'+encodeURIComponent(id),{method:'PATCH',headers:{Prefer:'return=minimal'},body:JSON.stringify(patch)},true);
    if(!upd.ok)queueUpdatePending=true;
   }catch(queueError){
    queueUpdatePending=true;
    console.warn('ShopMore saved a human-support request but could not update its queue metadata:',queueError.message);
   }
   // The request message is durable; never make the customer resubmit it just
   // because the separate conversation metadata update failed.
   return json(res,200,{ok:true,queueUpdatePending,message:'Your request has been sent to the SHOPMORE support team.'});
  }
  const message=String(body.message||'').trim();
  if(!message&&!Array.isArray(body.attachments))return json(res,400,{error:'Enter a message'});
  if(message.length>8000)return json(res,400,{error:'Message is too long'});
  let attachments=[];
  try { attachments=normalizeSupportAttachments(id,body.attachments,SUPABASE_URL); }
  catch(error) { return json(res,400,{error:error.message||'A support attachment is invalid. Please upload it again.'}); }
  const historyR=await supa('/rest/v1/support_messages?conversation_id=eq.'+encodeURIComponent(id)+'&is_internal=eq.false&select=sender_type,body&order=created_at.asc&limit=12',{},true);
  const history=historyR.ok?await historyR.json():[];
  const customerMessage=await saveMessage(id,'customer',auth?.user.id,message,attachments);
  // Once a customer requests a human agent, keep the thread in the admin queue.
  // Do not let the automated assistant answer over a human support conversation.
  if(conversation.status==='pending_support'||conversation.assigned_admin_id){
   try{await supa('/rest/v1/support_conversations?id=eq.'+encodeURIComponent(id),{method:'PATCH',headers:{Prefer:'return=minimal'},body:JSON.stringify({status:'pending_support',last_message_at:new Date().toISOString(),updated_at:new Date().toISOString()})},true);}
   catch(waitingError){console.warn('ShopMore saved a customer reply but could not refresh the human-support queue timestamp:',waitingError.message);}
   return json(res,200,{messages:[customerMessage],humanAvailable:true,waitingForHuman:true});
  }
  let verifiedOrder=null;
  const code=String(body.orderNumber||'').trim();
  try{
   if(code && auth){
    const filter=/^[0-9a-f-]{36}$/i.test(code)?'id':'tracking_code';
    const orderR=await supa('/rest/v1/orders?'+filter+'=eq.'+encodeURIComponent(code)+'&user_id=eq.'+encodeURIComponent(auth.user.id)+'&select=id,tracking_code,status,delivery_status,delivery_courier,delivery_tracking_reference,delivered_at,created_at,total&limit=1',{},true);
    if(orderR.ok)verifiedOrder=(await orderR.json())[0]||null;
   } else if(code && body.phone) {
    const orderR=await supa('/rest/v1/orders?tracking_code=eq.'+encodeURIComponent(code.toUpperCase())+'&select=id,tracking_code,status,delivery_status,delivery_courier,delivery_tracking_reference,delivered_at,created_at,total,phone&limit=1',{},true);
    if(orderR.ok){const found=(await orderR.json())[0];if(found&&samePhone(found.phone,body.phone)){verifiedOrder={...found};delete verifiedOrder.phone;}}
   }
   if(verifiedOrder){
    const timelineR=await supa('/rest/v1/order_status_history?order_id=eq.'+encodeURIComponent(verifiedOrder.id)+'&select=from_status,to_status,changed_at&order=changed_at.asc&limit=15',{},true);
    verifiedOrder.timeline=timelineR.ok?await timelineR.json():[];
   }
  }catch(orderContextError){
   console.warn('ShopMore could not retrieve optional order context after saving the customer message:',orderContextError.message);
   verifiedOrder=null;
  }
  let context;
  try{
   context=await contextFor(message,verifiedOrder);
   context.orderVerificationAttempted=!!code;
  }catch(contextError){
   console.warn('ShopMore support context lookup failed after customer message was saved:',contextError.message);
   context={products:[],productCatalogCount:0,productCategoryCounts:{},faqs:[],settings:{},verifiedOrder,orderVerificationAttempted:!!code};
  }

  let answer;
  try{answer=await askAI(message,history,context)}catch(e){answer=fallback(message,context);}
  const productAttachments=buildProductCards(message,answer,context.products);
  answer=removeProductTitleLines(answer,productAttachments);
  let assistantMessage=null;
  try{assistantMessage=await saveMessage(id,'assistant',null,answer,productAttachments);}
  catch(assistantSaveError){
   console.warn('ShopMore could not save an automated support reply; customer message remains saved:',assistantSaveError.message);
   await supa('/rest/v1/support_conversations?id=eq.'+encodeURIComponent(id),{method:'PATCH',headers:{Prefer:'return=minimal'},body:JSON.stringify({status:'pending_support',priority:'high',last_message_at:new Date().toISOString(),updated_at:new Date().toISOString(),order_id:verifiedOrder?.id||conversation.order_id||null,order_number:verifiedOrder?.tracking_code||code||conversation.order_number||''})},true).catch(error=>console.warn('ShopMore could not flag support conversation for human follow-up:',error.message));
   return json(res,200,{messages:[customerMessage],humanAvailable:true,waitingForHuman:true,assistantUnavailable:true});
  }
  try{
   await supa('/rest/v1/support_conversations?id=eq.'+encodeURIComponent(id),{method:'PATCH',headers:{Prefer:'return=minimal'},body:JSON.stringify({status:'pending_customer',last_message_at:new Date().toISOString(),updated_at:new Date().toISOString(),order_id:verifiedOrder?.id||conversation.order_id||null,order_number:verifiedOrder?.tracking_code||code||conversation.order_number||''})},true);
  }catch(queueUpdateError){console.warn('ShopMore saved support messages but could not refresh conversation queue metadata:',queueUpdateError.message);}
  return json(res,200,{messages:[customerMessage,assistantMessage],humanAvailable:true});
 }catch(e){return json(res,['AI_RATE_LIMIT_UNAVAILABLE','CLIENT_IP_ASSERTION_UNAVAILABLE'].includes(e.code)?503:500,{error:['AI_RATE_LIMIT_UNAVAILABLE','CLIENT_IP_ASSERTION_UNAVAILABLE'].includes(e.code)?'Support chat is temporarily unavailable. Please try again shortly.':e.message||'Support chat is temporarily unavailable'});}
};
module.exports.buildProductCards = buildProductCards;
module.exports.removeProductTitleLines = removeProductTitleLines;
