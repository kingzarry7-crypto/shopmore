const {json,requireAdmin,supa}=require('../_supabase');
function bodyOf(req){return typeof req.body==='string'?JSON.parse(req.body):(req.body||{});}
module.exports=async function(req,res){
 const adminSession=await requireAdmin(req,res);if(!adminSession)return;
 try{
  if(req.method==='GET'){
   const id=String(req.query?.id||'');
   if(id){
    const c=await supa('/rest/v1/support_conversations?id=eq.'+encodeURIComponent(id)+'&select=*&limit=1',{},true);
    if(!c.ok)throw new Error('Could not load conversation');
    const conversation=(await c.json())[0];if(!conversation)return json(res,404,{error:'Conversation not found'});
    const m=await supa('/rest/v1/support_messages?conversation_id=eq.'+encodeURIComponent(id)+'&select=*&order=created_at.asc&limit=200',{},true);
    if(!m.ok)throw new Error('Could not load conversation messages');
    return json(res,200,{conversation,messages:await m.json()});
   }
   const status=String(req.query?.status||'');
   const filter=status?'&status=eq.'+encodeURIComponent(status):'';
   const r=await supa('/rest/v1/support_conversations?select=id,user_id,guest_name,guest_email,order_number,subject,status,priority,channel,last_message_at,created_at,updated_at&order=last_message_at.desc&limit=150'+filter,{},true);
   if(!r.ok)throw new Error('Could not load support conversations');
   return json(res,200,{conversations:await r.json()});
  }
  const b=bodyOf(req),id=String(b.conversationId||'');
  if(req.method==='POST'){
   if(!id)return json(res,400,{error:'Conversation ID is required'});
   const message=String(b.message||'').trim();if(!message||message.length>8000)return json(res,400,{error:'Enter a reply under 8,000 characters'});
   const r=await supa('/rest/v1/support_messages',{method:'POST',headers:{Prefer:'return=representation'},body:JSON.stringify({conversation_id:id,sender_type:'admin',sender_id:adminSession.user.id,body:message})},true);
   if(!r.ok)throw new Error('Could not send reply');
   await supa('/rest/v1/support_conversations?id=eq.'+encodeURIComponent(id),{method:'PATCH',headers:{Prefer:'return=minimal'},body:JSON.stringify({status:'pending_customer',assigned_admin_id:adminSession.user.id,last_message_at:new Date().toISOString(),updated_at:new Date().toISOString()})},true);
   return json(res,201,{message:(await r.json())[0]});
  }
  if(req.method==='PATCH'){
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
  return json(res,405,{error:'Method not allowed'});
 }catch(e){return json(res,500,{error:e.message||'Support admin request failed'});}
};
