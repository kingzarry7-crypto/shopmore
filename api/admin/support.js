const {json,requireAdmin,supa,SUPABASE_URL}=require('../_supabase');
const {validSupportAttachmentPath}=require('../../lib/support/attachments');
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
      const path=String(attachment&&attachment.path||'');
      const type=String(attachment&&attachment.type||'').toLowerCase();
      if(!validSupportAttachmentPath(id,path,type))return {name:'Attachment',type:'',path:'',url:''};
      try{
       const signed=await supa('/storage/v1/object/sign/support-attachments/'+path.split('/').map(encodeURIComponent).join('/'),{method:'POST',body:JSON.stringify({expiresIn:3600})},true);
       if(!signed.ok)return {name:'Attachment',type,path,url:''};
       const payload=await signed.json();
       let signedPath=String(payload.signedURL||payload.signedUrl||'');
       if(signedPath.startsWith('/object/'))signedPath='/storage/v1'+signedPath;
       const url = /^https?:\/\//i.test(signedPath) ? signedPath : SUPABASE_URL + signedPath;
       const name=String(attachment.name||'Image').replace(/[\u0000-\u001f\u007f]/g,' ').trim().slice(0,120)||'Image';
       return {name,type,path,url};
      }catch(_error){return {name:'Attachment',type,path,url:''};}
     }));
    }
    const readUpdate=await supa('/rest/v1/support_messages?conversation_id=eq.'+encodeURIComponent(id)+'&sender_type=eq.customer&is_internal=eq.false&is_read=eq.false',{method:'PATCH',headers:{Prefer:'return=minimal'},body:JSON.stringify({is_read:true,read_at:new Date().toISOString()})},true);
    if(!readUpdate.ok)console.warn('ShopMore could not update administrator support read receipts:',readUpdate.status);
    return json(res,200,{conversation,messages});
   }
   const status=String(req.query?.status||'');
   const priority=String(req.query?.priority||'');
   const assignment=String(req.query?.assignment||'');
   const sort=String(req.query?.sort||'priority');
   const search=String(req.query?.search||'').trim();
   if(search.length>80|| (search&&!/^[A-Za-z0-9@.+ -]+$/.test(search)))return json(res,400,{error:'Search must use letters, numbers, spaces, @, dot, plus or hyphen (maximum 80 characters)'});
   const searchFilter=search?'&or='+encodeURIComponent('(guest_name.ilike.*'+search+'*,guest_email.ilike.*'+search+'*,order_number.ilike.*'+search+'*,subject.ilike.*'+search+'*)'):'';
   const order=sort==='oldest'?'last_message_at.asc':'last_message_at.desc';
   const statusFilter=status==='unresolved'?'&status=neq.resolved':(['open','pending_customer','pending_support','resolved'].includes(status)?'&status=eq.'+status:'');
   const priorityFilter=['low','normal','high','urgent'].includes(priority)?'&priority=eq.'+priority:'';
   const assignmentFilter=assignment==='unassigned'?'&assigned_admin_id=is.null':assignment==='assigned'?'&assigned_admin_id=not.is.null':'';
   const requestedLimit=Number.parseInt(req.query?.limit,10);
   const pageLimit=Number.isFinite(requestedLimit)?Math.min(100,Math.max(1,requestedLimit)):100;
   const requestedOffset=Number.parseInt(req.query?.offset,10);
   const pageOffset=Number.isFinite(requestedOffset)?Math.min(1000000,Math.max(0,requestedOffset)):0;
   const r=await supa('/rest/v1/support_conversations?select=id,user_id,guest_name,guest_email,order_number,subject,status,priority,channel,assigned_admin_id,last_message_at,created_at,updated_at&order='+order+'&limit='+pageLimit+'&offset='+pageOffset+statusFilter+priorityFilter+assignmentFilter+searchFilter,{},true);
   if(!r.ok)throw new Error('Could not load support conversations');
   const conversations=await r.json();
   const unreadCounts={};
   let unreadCountsAvailable=true;
   if(conversations.length){
    const ids=conversations.map(item=>item.id).filter(Boolean);
    for(let offset=0;offset<50000;offset+=1000){
     const unread=await supa('/rest/v1/support_messages?conversation_id=in.('+ids.join(',')+')&sender_type=eq.customer&is_internal=eq.false&is_read=eq.false&select=conversation_id&order=created_at.asc&limit=1000&offset='+offset,{},true);
     if(!unread.ok){unreadCountsAvailable=false;console.warn('ShopMore could not load support unread counts:',unread.status);break;}
     const rows=await unread.json();
     if(!Array.isArray(rows)){unreadCountsAvailable=false;console.warn('ShopMore received invalid support unread-count data');break;}
     rows.forEach(row=>{unreadCounts[row.conversation_id]=(unreadCounts[row.conversation_id]||0)+1;});
     if(rows.length<1000)break;
     if(offset>=49000){unreadCountsAvailable=false;console.warn('ShopMore unread-count pagination reached its safety limit');}
    }
   }
   if(unreadCountsAvailable)conversations.forEach(item=>{item.unread_count=unreadCounts[item.id]||0;});
   return json(res,200,{conversations,unreadCountsAvailable,hasMore:conversations.length===pageLimit,limit:pageLimit,offset:pageOffset});
  }
  const b=bodyOf(req),id=String(b.conversationId||'');
  if(req.method==='POST'){
   if(b.kind==='faq'){
    const question=String(b.question||'').trim(),answer=String(b.answer||'').trim();
    if(!question||!answer||question.length>500||answer.length>5000)return json(res,400,{error:'Enter a question and answer within the length limits'});
    const f=await supa('/rest/v1/support_faqs',{method:'POST',headers:{Prefer:'return=representation'},body:JSON.stringify({question,answer,category:String(b.category||'general').slice(0,80),active:b.active!==false,sort_order:Number(b.sort_order)||0,created_by:adminSession.user.id})},true);
    if(!f.ok)throw new Error('Could not save FAQ');return json(res,201,{faq:(await f.json())[0]});
   }
   if(!id)return json(res,400,{error:'Conversation ID is required'});
   const message=String(b.message||'').trim();if(!message||message.length>8000)return json(res,400,{error:'Enter a reply under 8,000 characters'});
   const r=await supa('/rest/v1/support_messages',{method:'POST',headers:{Prefer:'return=representation'},body:JSON.stringify({conversation_id:id,sender_type:'admin',sender_id:adminSession.user.id,body:message})},true);
   if(!r.ok)throw new Error('Could not send reply');
   const savedMessage=(await r.json())[0];
   let conversationUpdatePending=false;
   try{
    const updated=await supa('/rest/v1/support_conversations?id=eq.'+encodeURIComponent(id),{method:'PATCH',headers:{Prefer:'return=minimal'},body:JSON.stringify({status:'pending_customer',assigned_admin_id:adminSession.user.id,last_message_at:new Date().toISOString(),updated_at:new Date().toISOString()})},true);
    if(!updated.ok)conversationUpdatePending=true;
   }catch(updateError){
    conversationUpdatePending=true;
    console.warn('ShopMore saved the administrator reply but could not update conversation status:',updateError.message);
   }
   // The message is durable. Never return an error that could cause the admin UI
   // to retry and create a duplicate merely because queue metadata failed.
   return json(res,201,{message:savedMessage,conversationUpdatePending});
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
   if(b.claim===true){patch.assigned_admin_id=adminSession.user.id;if(!b.status)patch.status='pending_support';patch.resolved_at=null;}
   if(b.release===true)patch.assigned_admin_id=null;
   if(b.status==='resolved')patch.resolved_at=new Date().toISOString();
   if(b.status&&b.status!=='resolved')patch.resolved_at=null;
   patch.updated_at=new Date().toISOString();
   const claimFilter=b.claim===true?'&assigned_admin_id=is.null':'';
   const r=await supa('/rest/v1/support_conversations?id=eq.'+encodeURIComponent(id)+claimFilter,{method:'PATCH',headers:{Prefer:'return=representation'},body:JSON.stringify(patch)},true);
   if(!r.ok)throw new Error('Could not update conversation');
   const updatedRows=await r.json();
   if(b.claim===true&&!updatedRows.length)return json(res,409,{error:'This conversation has already been assigned. Refresh the inbox.'});
   return json(res,200,{conversation:updatedRows[0]||null});
  }
  if(req.method==='DELETE'&&String(req.query?.kind||'')==='faq'){
   const faqId=String(req.query?.id||'');if(!faqId)return json(res,400,{error:'FAQ ID is required'});
   const fr=await supa('/rest/v1/support_faqs?id=eq.'+encodeURIComponent(faqId),{method:'DELETE'},true);
   if(!fr.ok)throw new Error('Could not delete FAQ');return json(res,200,{ok:true});
  }
  return json(res,405,{error:'Method not allowed'});
 }catch(e){return json(res,500,{error:e.message||'Support admin request failed'});}
};
