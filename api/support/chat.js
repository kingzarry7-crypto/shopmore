const crypto = require('crypto');
const { json, currentUser, supa, SUPABASE_URL } = require('../_supabase');
const { consumeAiRateLimit, requestIp } = require('../_ai-rate-limit');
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
async function signedMessages(messages, conversationId) {
  return Promise.all((messages||[]).map(async message => ({...message,attachments:await Promise.all((message.attachments||[]).map(async attachment => {const path=String(attachment.path||'');if(!path.startsWith(conversationId+'/'))return {...attachment,url:''};try{const r=await supa('/storage/v1/object/sign/support-attachments/'+path.split('/').map(encodeURIComponent).join('/'),{method:'POST',body:JSON.stringify({expiresIn:3600})},true);if(!r.ok)return {...attachment,url:''};const p=await r.json();let u=String(p.signedURL||p.signedUrl||'');if(u.startsWith('/object/'))u='/storage/v1'+u;return {...attachment,url:/^https?:\/\//i.test(u)?u:SUPABASE_URL+u};}catch(_){return {...attachment,url:''};}}))}))); 
}
async function saveMessage(conversationId, senderType, senderId, body, attachments) {
  const r = await supa('/rest/v1/support_messages', { method:'POST', headers:{Prefer:'return=representation'}, body:JSON.stringify({
    conversation_id:conversationId, sender_type:senderType, sender_id:senderId || null,
    body:String(body || '').slice(0,8000), attachments:Array.isArray(attachments)?attachments.slice(0,4):[]
  }) }, true);
  if (!r.ok) throw new Error('Could not save support message');
  const rows=await r.json(); return rows[0];
}
async function contextFor(message, verifiedOrder) {
  const [productsR, faqsR, settingsR] = await Promise.all([
    supa('/rest/v1/products?active=eq.true&select=title,category,price,description,stock&order=created_at.desc&limit=15',{},true),
    supa('/rest/v1/support_faqs?active=eq.true&select=question,answer,category&order=sort_order.asc&limit=40',{},true),
    supa('/rest/v1/support_settings?id=eq.1&select=assistant_name,system_instructions,whatsapp_number,support_email,business_hours,delivery_policy,returns_policy,payment_methods,ai_enabled&limit=1',{},true)
  ]);
  const products=productsR.ok?await productsR.json():[];
  const faqs=faqsR.ok?await faqsR.json():[];
  const settings=settingsR.ok?(await settingsR.json())[0]||{}:{};
  return { products, faqs, settings, verifiedOrder };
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
  if(/product information|tell me about.*product/.test(text)) return 'Sure — tell me the product name or paste its link. I can check the live ShopMore product listing for its price, description and available stock.';
  if(/account problem|login problem|sign.?in|password|otp/.test(text)) return 'I can help with account access. Please describe the error you see. Never share your password or one-time verification code with anyone, including support.';
  if(/payment|checkout|card|flutterwave|pay/.test(text)) return 'For payment or checkout problems, please tell me the order number (if one was created), the payment method, and the error you saw. Please do not share your card number, PIN, CVV or OTP.';
  if(/delivery|shipping|dispatch/.test(text)) return settings.delivery_policy || 'Delivery information depends on the destination and order. Tell me your city/state or ask me to connect you to a support agent for confirmation.';
  if(/product|price|stock|available/.test(text)) {
    const matches=(context.products||[]).filter(p=>(String(p.title)+' '+String(p.category)).toLowerCase().split(/\s+/).some(w=>w.length>3&&text.includes(w)));
    if(matches.length) return matches.slice(0,4).map(p=>p.title+' — ₦'+Number(p.price).toLocaleString('en-NG')+'; '+(Number(p.stock)>0?'in stock':'stock currently unavailable')).join('\n');
  }
  return 'Thanks for contacting SHOPMORE. I can help with orders, products, payments, delivery, returns and account access. You can choose one of the options below or select “Speak to a Human” and I’ll pass your issue to our support team.';
}
async function askAI(message, history, context) {
  const key=String(process.env.OPENAI_API_KEY||process.env.AI_API_KEY||'').trim();
  if(!key || context.settings.ai_enabled===false) return fallback(message,context);
  const base=String(process.env.OPENAI_BASE_URL||'https://api.openai.com/v1').replace(/\/$/,'');
  const model=String(process.env.OPENAI_MODEL||'gpt-4o-mini');
  const system=[
    'You are the SHOPMORE customer support assistant for a Nigerian online marketplace. Be concise, warm and professional.',
    context.settings.system_instructions || '',
    'NON-NEGOTIABLE SAFETY RULES: Never invent an order status, tracking number, delivery date, stock quantity, policy, refund approval or payment result.',
    'Only state order facts present in VERIFIED_ORDER_CONTEXT. If it is absent, ask the customer to sign in and verify their order or escalate to a human.',
    'Use only the supplied live product, FAQ and policy context. If information is missing, say you cannot confirm it and offer human support.',
    'Never request card numbers, CVV, PINs, passwords or one-time passcodes. Never claim to have performed an action you did not perform.',
    'VERIFIED_ORDER_CONTEXT: '+JSON.stringify(context.verifiedOrder||null),
    'STORE_CONTEXT: '+JSON.stringify({products:context.products,faqs:context.faqs,settings:context.settings})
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
   const guestToken=String(body.guestToken||'');
   const latest=auth
    ?await supa('/rest/v1/support_conversations?user_id=eq.'+encodeURIComponent(auth.user.id)+'&status=neq.resolved&select=id,status,subject&order=last_message_at.desc&limit=1',{},true)
    :guestToken?await supa('/rest/v1/support_conversations?guest_access_hash=eq.'+encodeURIComponent(hash(guestToken))+'&status=neq.resolved&select=id,status,subject&order=last_message_at.desc&limit=1',{},true):null;
   if(!latest)return json(res,200,{conversationId:null,messages:[],authenticated:false});
   if(!latest.ok)throw new Error('Could not resume your support conversation');
   const conversation=(await latest.json())[0];
   if(!conversation)return json(res,200,{conversationId:null,messages:[]});
   const history=await supa('/rest/v1/support_messages?conversation_id=eq.'+encodeURIComponent(conversation.id)+'&is_internal=eq.false&select=id,sender_type,body,attachments,created_at&order=created_at.asc&limit=100',{},true);
   if(!history.ok)throw new Error('Could not load your support history');
   const messages=await signedMessages(await history.json(),conversation.id);return json(res,200,{conversationId:conversation.id,status:conversation.status,subject:conversation.subject,humanMode:String(conversation.subject||'').toLowerCase().includes('king zarry'),messages,authenticated:!!auth});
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
   const welcome=settings.welcome_message||'Hello! 👋 Welcome to SHOPMORE. I’m your SHOPMORE virtual assistant. I’m here to help you with your shopping experience. What can I help you with today?';
   const first=await saveMessage(conversation.id,'assistant',null,welcome,[]);
   return json(res,201,{conversationId:conversation.id,guestToken,messages:[first],authenticated:!!auth});
  }
  const id=String(body.conversationId||'');
  if(!id)return json(res,400,{error:'Conversation ID is required'});
  const guestToken=String(body.guestToken||'');
  const conversation=await loadConversation(id,auth,guestToken);
  if(!conversation)return json(res,404,{error:'Conversation not found'});
  if(action==='history'){
   const r=await supa('/rest/v1/support_messages?conversation_id=eq.'+encodeURIComponent(id)+'&is_internal=eq.false&select=id,sender_type,body,attachments,created_at&order=created_at.asc&limit=100',{},true);
   if(!r.ok)throw new Error('Could not load conversation history');
   return json(res,200,{messages:await signedMessages(await r.json(),id),status:conversation.status});
  }
  if(action==='clear'){
   try{
    const listed=await supa('/storage/v1/object/list/support-attachments',{method:'POST',body:JSON.stringify({prefix:id,limit:1000})},true);
    if(listed.ok){const objects=await listed.json();const prefixes=(objects||[]).filter(x=>x&&x.name).map(x=>id+'/'+x.name);if(prefixes.length)await supa('/storage/v1/object/support-attachments',{method:'DELETE',body:JSON.stringify({prefixes})},true);}
   }catch(_cleanupError){}
   const deleted=await supa('/rest/v1/support_conversations?id=eq.'+encodeURIComponent(id),{method:'DELETE'},true);
   if(!deleted.ok)throw new Error('Could not clear this conversation');
   return json(res,200,{ok:true});
  }
  if(action==='escalate'){
   const note=String(body.message||'The customer requested a human support agent.').slice(0,2000);
   await saveMessage(id,'customer',auth?.user.id,note,[]);
   const patch={status:'pending_support',priority:'high',updated_at:new Date().toISOString(),last_message_at:new Date().toISOString()};
   if(body.name)patch.guest_name=String(body.name).slice(0,120);
   if(body.orderNumber)patch.order_number=String(body.orderNumber).slice(0,120);
   const upd=await supa('/rest/v1/support_conversations?id=eq.'+encodeURIComponent(id),{method:'PATCH',headers:{Prefer:'return=minimal'},body:JSON.stringify(patch)},true);
   if(!upd.ok)throw new Error('Could not request human support');
   return json(res,200,{ok:true,message:'Your request has been sent to the SHOPMORE support team.'});
  }
  const message=String(body.message||'').trim();
  if(!message&&!Array.isArray(body.attachments))return json(res,400,{error:'Enter a message'});
  if(message.length>8000)return json(res,400,{error:'Message is too long'});
  const attachments=Array.isArray(body.attachments)?body.attachments.slice(0,4).filter(a=>a&&String(a.path||'').startsWith(id+'/')&&String(a.url||'').startsWith(SUPABASE_URL+'/storage/v1/object/sign/support-attachments/'+id+'/')&&/^(image\/|video\/|audio\/|application\/pdf)/i.test(String(a.type||''))).map(a=>({name:String(a.name||'Attachment').slice(0,120),path:String(a.path||'').slice(0,500),url:String(a.url||'').slice(0,2000),type:String(a.type||'').slice(0,80)})):[];
  const historyR=await supa('/rest/v1/support_messages?conversation_id=eq.'+encodeURIComponent(id)+'&is_internal=eq.false&select=sender_type,body&order=created_at.asc&limit=12',{},true);
  const history=historyR.ok?await historyR.json():[];
  const customerMessage=await saveMessage(id,'customer',auth?.user.id,message,attachments);
  if(body.mode==='human'||String(conversation.subject||'').toLowerCase().includes('king zarry')){
   const now=new Date().toISOString();const updated=await supa('/rest/v1/support_conversations?id=eq.'+encodeURIComponent(id),{method:'PATCH',headers:{Prefer:'return=minimal'},body:JSON.stringify({status:'pending_support',last_message_at:now,updated_at:now,subject:'Chat with King Zarry'})},true);if(!updated.ok)throw new Error('Message saved, but the conversation could not be updated');
   return json(res,200,{messages:[customerMessage],humanAvailable:true,humanMode:true});
  }
  let verifiedOrder=null;
  const code=String(body.orderNumber||'').trim();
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
  const context=await contextFor(message,verifiedOrder);context.orderVerificationAttempted=!!code;

  let answer;
  try{answer=await askAI(message,history,context)}catch(e){answer=fallback(message,context);}
  const assistantMessage=await saveMessage(id,'assistant',null,answer,[]);
  await supa('/rest/v1/support_conversations?id=eq.'+encodeURIComponent(id),{method:'PATCH',headers:{Prefer:'return=minimal'},body:JSON.stringify({status:'pending_customer',last_message_at:new Date().toISOString(),updated_at:new Date().toISOString(),order_id:verifiedOrder?.id||conversation.order_id||null,order_number:verifiedOrder?.tracking_code||code||conversation.order_number||''})},true);
  return json(res,200,{messages:[customerMessage,assistantMessage],humanAvailable:true});
 }catch(e){return json(res,['AI_RATE_LIMIT_UNAVAILABLE','CLIENT_IP_ASSERTION_UNAVAILABLE'].includes(e.code)?503:500,{error:['AI_RATE_LIMIT_UNAVAILABLE','CLIENT_IP_ASSERTION_UNAVAILABLE'].includes(e.code)?'Support chat is temporarily unavailable. Please try again shortly.':e.message||'Support chat is temporarily unavailable'});}
};
