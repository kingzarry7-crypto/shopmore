const {json,requireUser,supa}=require('./_supabase');
module.exports=async function(req,res){
 const session=await requireUser(req,res);if(!session)return;
 if(req.method==='PATCH'){try{const b=typeof req.body==='string'?JSON.parse(req.body):(req.body||{}),id=String(b.id||'');if(!id)return json(res,400,{error:'Message id required'});const r=await supa(`/rest/v1/messages?id=eq.${encodeURIComponent(id)}&user_id=eq.${encodeURIComponent(session.user.id)}`,{method:'PATCH',headers:{Prefer:'return=minimal'},body:JSON.stringify({read_at:new Date().toISOString()})},true);if(!r.ok)return json(res,400,{error:'Could not mark message read'});return json(res,200,{ok:true});}catch(e){return json(res,400,{error:e.message||'Message update failed'});}}
 if(req.method!=='GET')return json(res,405,{error:'Method not allowed'});
 try{const r=await supa(`/rest/v1/messages?user_id=eq.${encodeURIComponent(session.user.id)}&select=id,title,body,category,read_at,created_at&order=created_at.desc&limit=30`,{},true);if(!r.ok)throw new Error('Could not load messages');return json(res,200,{messages:await r.json()});}catch(e){return json(res,500,{error:e.message});}
};
