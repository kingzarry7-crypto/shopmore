const crypto=require('crypto');
const {json,currentUser,supa,SUPABASE_URL}=require('../_supabase');
function hash(v){return crypto.createHash('sha256').update(String(v)).digest('hex')}
module.exports=async function(req,res){
 if(req.method!=='POST')return json(res,405,{error:'Method not allowed'});
 try{
  const b=typeof req.body==='string'?JSON.parse(req.body):(req.body||{}),auth=await currentUser(req),id=String(b.conversationId||''),guestToken=String(b.guestToken||'');
  if(!id)return json(res,400,{error:'Conversation ID is required'});
  const base='/rest/v1/support_conversations?id=eq.'+encodeURIComponent(id);
  let owned=false;
  if(auth){const check=await supa(base+'&user_id=eq.'+encodeURIComponent(auth.user.id)+'&select=id&limit=1',{},true);if(!check.ok)throw new Error('Could not verify conversation');owned=(await check.json()).length>0;}
  if(!owned&&guestToken){const check=await supa(base+'&guest_access_hash=eq.'+encodeURIComponent(hash(guestToken))+'&select=id&limit=1',{},true);if(!check.ok)throw new Error('Could not verify conversation');owned=(await check.json()).length>0;}
  if(!owned)return json(res,404,{error:'Conversation not found'});
  const mime=String(b.type||'').toLowerCase();
  if(!['image/jpeg','image/png','image/webp'].includes(mime))return json(res,400,{error:'Attach a JPG, PNG or WEBP image'});
  const raw=String(b.data||'').replace(/^data:[^,]+,/,''),buffer=Buffer.from(raw,'base64');
  if(!buffer.length||buffer.length>3*1024*1024)return json(res,413,{error:'Image must be smaller than 3 MB'});
  const ext=mime==='image/jpeg'?'jpg':mime==='image/png'?'png':'webp';
  const path=id+'/'+crypto.randomUUID()+'.'+ext;
  const saved=await supa('/storage/v1/object/support-attachments/'+path,{method:'POST',headers:{'Content-Type':mime,'x-upsert':'false'},body:buffer},true);
  if(!saved.ok)throw new Error('Could not upload attachment');
  const signed=await supa('/storage/v1/object/sign/support-attachments/'+path,{method:'POST',body:JSON.stringify({expiresIn:86400})},true);
  if(!signed.ok)throw new Error('Attachment uploaded but could not create a secure preview');
  const result=await signed.json();
  return json(res,201,{attachment:{name:String(b.name||'Image').slice(0,120),type:mime,path,url:SUPABASE_URL+(result.signedURL||'')}});
 }catch(e){return json(res,500,{error:e.message||'Attachment upload failed'});}
};
