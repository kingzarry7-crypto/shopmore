const {json,requireAdmin,supa,SUPABASE_URL}=require('../_supabase');
function bodyOf(req){return typeof req.body==='string'?JSON.parse(req.body):(req.body||{});}
module.exports=async function(req,res){
 const adminSession=await requireAdmin(req,res);if(!adminSession)return;
 try{
  if(req.method==='GET'){
   if(String(req.query?.resources||'')==='management'){
    const [f,sr]=await Promise.all([
     supa('/rest/v1/support_faqs?select=*&order=sort_order.asc&limit=100',{},true),
     supa('/rest/v1/support_settings?id=eq.1&select=*&limit=1',{},true)
    ]);
    const mr=await supa('/rest/v1/support_messages?sender_type=eq.customer&select=body,created_at&order=created_at.desc&limit=500',{},true);
    if(!f.ok||!sr.ok)throw new Error('Could not load support configuration');
    const complaintStats={orders:0,delivery:0,payments:0,refunds:0,products:0,accounts:0,other:0};
    if(mr.ok){(await mr.json()).forEach(m=>{const t=String(m.body||'').toLowerCase();let key='other';if(/track|order|cancel/.test(t))key='orders';else if(/deliver|arriv|shipping|courier/.test(t))key='delivery';else if(/pay|checkout|card|transfer/.test(t))key='payments';else if(/refund|return|damaged|wrong item/.test(t))key='refunds';else if(/product|stock|price/.test(t))key='products';else if(/login|account|password|otp/.test(t))key='accounts';complaintStats[key]++;});}
    return json(res,200,{faqs:await f.json(),settings:(await sr.json())[0]||{},complaintStats});
   }
   const id=String(req.query?.id||'');
   if(id){
    const c=await supa('/rest/v1/support_conversations?id=eq.'+encodeURIComponent(id)+'&select=*&limit=1',{},true);
    if(!c.ok)throw new Error('Could not load conversation');
    const conversation=(await c.json())[0];if(!conversation)return json(res,404,{error:'Conversation not found'});
    const m=await supa('/rest/v1/support_messages?conversation_id=eq.'+encodeURIComponent(id)+'&select=*&order=created_at.asc&limit=200',{},true);
    if(!m.ok)throw new Error('Could not load conversation messages');
    const messages=await m.json();
    for(const message of messages){
     if(!Array.isArray(message.attachments))continue;
     message.attachments=await Promise.all(message.attachments.map(async attachment=>{
      const path=String(attachment.path||'');
      if(!path.startsWith(id+'/'))return {...attachment,url:''};
      try{
       const signed=await supa('/storage/v1/object/sign/support-attachments/'+path.split('/').map(encodeURIComponent).join('/'),{method:'POST',body:JSON.stringify({expiresIn:3600})},true);
       if(!signed.ok)return {...attachment,url:''};
       const payload=await signed.json();
       let signedPath=String(payload.signedURL||payload.signedUrl||'');
       if(signedPath.startsWith('/object/'))signedPath='/storage/v1'+signedPath;
       const url = /^https?:\/\//i.test(signedPath) ? signedPath : SUPABASE_URL + signedPath;
       return {...attachment,url};
      }catch(_error){return {...attachment,url:''};}
     }));
    }
    return json(res,200,{conversation,messages});
   }
   const status=String(req.query?.status||'');
   const filter=status?'&status=eq.'+encodeURIComponent(status):'';
   const r=await supa('/rest/v1/support_conversations?select=id,user_id,guest_name,guest_email,order_number,subject,status,priority,channel,last_message_at,created_at,updated_at&order=last_message_at.desc&limit=150'+filter,{},true);
   if(!r.ok)throw new Error('Could not load support conversations');
   return json(res,200,{conversations:await r.json()});
  }
  const b=bodyOf(req),id=String(b.conversationId||'');
  if(req.method==='POST'){
   if(b.kind==='presence'){const now=new Date().toISOString();const r=await supa('/rest/v1/support_settings?id=eq.1',{method:'PATCH',headers:{Prefer:'return=minimal'},body:JSON.stringify({admin_online:b.online!==false,admin_last_seen_at:now,updated_at:now})},true);if(!r.ok)throw new Error('Could not update chat availability');return json(res,200,{ok:true,online:b.online!==false,lastSeen:now});}
   if(b.kind==='faq'){
    const question=String(b.question||'').trim(),answer=String(b.answer||'').trim();
    if(!question||!answer||question.length>500||answer.length>5000)return json(res,400,{error:'Enter a question and answer within the length limits'});
    const f=await supa('/rest/v1/support_faqs',{method:'POST',headers:{Prefer:'return=representation'},body:JSON.stringify({question,answer,category:String(b.category||'general').slice(0,80),active:b.active!==false,sort_order:Number(b.sort_order)||0,created_by:adminSession.user.id})},true);
    if(!f.ok)throw new Error('Could not save FAQ');return json(res,201,{faq:(await f.json())[0]});
   }
   if(!id)return json(res,400,{error:'Conversation ID is required'});
   const message=String(b.message||'').trim(),attachments=Array.isArray(b.attachments)?b.attachments.slice(0,4).filter(a=>a&&String(a.path||'').startsWith(id+'/')&&String(a.url||'').startsWith(SUPABASE_URL+'/storage/v1/object/sign/support-attachments/'+id+'/')&&/^(image\/|video\/|audio\/|application\/pdf)/i.test(String(a.type||''))).map(a=>({name:String(a.name||'Attachment').slice(0,120),path:String(a.path||'').slice(0,500),url:String(a.url||'').slice(0,2000),type:String(a.type||'').slice(0,80)})):[];if((!message&&!attachments.length)||message.length>8000)return json(res,400,{error:'Enter a reply or attach a file (message limit: 8,000 characters)'});
   const r=await supa('/rest/v1/support_messages',{method:'POST',headers:{Prefer:'return=representation'},body:JSON.stringify({conversation_id:id,sender_type:'admin',sender_id:adminSession.user.id,body:message,attachments})},true);
   if(!r.ok)throw new Error('Could not send reply');
   await supa('/rest/v1/support_conversations?id=eq.'+encodeURIComponent(id),{method:'PATCH',headers:{Prefer:'return=minimal'},body:JSON.stringify({status:'pending_customer',assigned_admin_id:adminSession.user.id,last_message_at:new Date().toISOString(),updated_at:new Date().toISOString(),admin_online:true,admin_last_seen_at:new Date().toISOString()})},true);
   return json(res,201,{message:(await r.json())[0]});
  }
  if(req.method==='PATCH'){
   if(b.kind==='settings'){
    const allowed=['assistant_name','welcome_message','system_instructions','whatsapp_number','support_email','business_hours','delivery_policy','returns_policy','payment_methods','ai_enabled'];
    const patch={updated_at:new Date().toISOString()};
    allowed.forEach(k=>{if(b[k]!==undefined)patch[k]=typeof b[k]==='string'?b[k].slice(0,k==='system_instructions'?8000:5000):Boolean(b[k]);});
    const sr=await supa('/rest/v1/support_settings?id=eq.1',{method:'PATCH',headers:{Prefer:'return=representation'},body:JSON.stringify(patch)},true);
    if(!sr.ok)throw new Error('Could not update support settings');return json(res,200,{settings:(await sr.json())[0]||null});
   }
   if(b.kind==='faq'){
    const faqId=String(b.id||'');if(!faqId)return json(res,400,{error:'FAQ ID is required'});
    const patch={};['question','answer','category','active','sort_order'].forEach(k=>{if(b[k]!==undefined)patch[k]=b[k]});
    patch.updated_at=new Date().toISOString();
    const fr=await supa('/rest/v1/support_faqs?id=eq.'+encodeURIComponent(faqId),{method:'PATCH',headers:{Prefer:'return=representation'},body:JSON.stringify(patch)},true);
    if(!fr.ok)throw new Error('Could not update FAQ');return json(res,200,{faq:(await fr.json())[0]||null});
   }
   if(!id)return json(res,400,{error:'Conversation ID is required'});
   const patch={};if(['open','pending_customer','pending_support','resolved'].includes(b.status))patch.status=b.status;
   if(['low','normal','high','urgent'].includes(b.priority))patch.priority=b.priority;
   if(b.status==='resolved')patch.resolved_at=new Date().toISOString();
   if(b.status&&b.status!=='resolved')patch.resolved_at=null;
   patch.updated_at=new Date().toISOString();
   const r=await supa('/rest/v1/support_conversations?id=eq.'+encodeURIComponent(id),{method:'PATCH',headers:{Prefer:'return=representation'},body:JSON.stringify(patch)},true);
   if(!r.ok)throw new Error('Could not update conversation');
   return json(res,200,{conversation:(await r.json())[0]||null});
  }
  if(req.method==='DELETE'&&String(req.query?.kind||'')==='faq'){
   const faqId=String(req.query?.id||'');if(!faqId)return json(res,400,{error:'FAQ ID is required'});
   const fr=await supa('/rest/v1/support_faqs?id=eq.'+encodeURIComponent(faqId),{method:'DELETE'},true);
   if(!fr.ok)throw new Error('Could not delete FAQ');return json(res,200,{ok:true});
  }
  return json(res,405,{error:'Method not allowed'});
 }catch(e){return json(res,500,{error:e.message||'Support admin request failed'});}
};
