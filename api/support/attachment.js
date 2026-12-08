const crypto=require('crypto');
const {json,currentUser,supa,SUPABASE_URL}=require('../_supabase');
const {consumeAiRateLimit,requestIp}=require('../_ai-rate-limit');
const {removeSupportAttachmentPaths}=require('../../lib/support/storage');
function hash(v){return crypto.createHash('sha256').update(String(v)).digest('hex')}
module.exports=async function(req,res){
 if(req.method!=='POST')return json(res,405,{error:'Method not allowed'});
 try{
  let allowed;
  try{allowed=await consumeAiRateLimit({bucket:'support_attachment',subject:requestIp(req),limit:8,windowSeconds:300});}
  catch(_){return json(res,503,{error:'Image uploads are temporarily unavailable. Please try again shortly.'});}
  if(!allowed)return json(res,429,{error:'Too many image uploads. Please wait a few minutes.'});
  const b=typeof req.body==='string'?JSON.parse(req.body):(req.body||{}),auth=await currentUser(req),id=String(b.conversationId||''),guestToken=String(b.guestToken||'');
  if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id))return json(res,400,{error:'A valid conversation ID is required'});
  const base='/rest/v1/support_conversations?id=eq.'+encodeURIComponent(id);
  let owned=false;
  if(auth){const check=await supa(base+'&user_id=eq.'+encodeURIComponent(auth.user.id)+'&select=id&limit=1',{},true);if(!check.ok)throw new Error('Could not verify conversation');owned=(await check.json()).length>0;}
  if(!owned&&guestToken){const check=await supa(base+'&guest_access_hash=eq.'+encodeURIComponent(hash(guestToken))+'&select=id&limit=1',{},true);if(!check.ok)throw new Error('Could not verify conversation');owned=(await check.json()).length>0;}
  if(!owned)return json(res,404,{error:'Conversation not found'});
  const mime=String(b.type||'').toLowerCase();
  if(!['image/jpeg','image/png','image/webp'].includes(mime))return json(res,400,{error:'Attach a JPG, PNG or WEBP image'});
  const raw=String(b.data||'').replace(/^data:[^,]+,/,''),buffer=Buffer.from(raw,'base64');
  if(!buffer.length||buffer.length>3*1024*1024)return json(res,413,{error:'Image must be smaller than 3 MB'});
  const valid=mime==='image/jpeg'?buffer[0]===0xff&&buffer[1]===0xd8&&buffer[2]===0xff:mime==='image/png'?buffer.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])):buffer.toString('ascii',0,4)==='RIFF'&&buffer.toString('ascii',8,12)==='WEBP';
  if(!valid)return json(res,400,{error:'The uploaded file does not match its image type'});
  const ext=mime==='image/jpeg'?'jpg':mime==='image/png'?'png':'webp';
  const path=id+'/'+crypto.randomUUID()+'.'+ext;
  const saved=await supa('/storage/v1/object/support-attachments/'+path,{method:'POST',headers:{'Content-Type':mime,'x-upsert':'false'},body:buffer},true);
  if(!saved.ok)throw new Error('Could not upload attachment');
  const signed=await supa('/storage/v1/object/sign/support-attachments/'+path,{method:'POST',body:JSON.stringify({expiresIn:86400})},true);
  if(!signed.ok){
   try{await removeSupportAttachmentPaths(supa,[path]);}
   catch(cleanupError){console.warn('ShopMore failed to roll back an attachment without a signed preview:',cleanupError);}
   throw new Error('Attachment uploaded but could not create a secure preview. Please try again.');
  }
  const result=await signed.json();
  let signedPath=String(result.signedURL||result.signedUrl||'');
  if(signedPath.startsWith('/object/'))signedPath='/storage/v1'+signedPath;
  const signedUrl=/^https?:\/\//i.test(signedPath)?signedPath:SUPABASE_URL+signedPath;
  const name=String(b.name||'Image').replace(/[\\u0000-\\u001f\\u007f]/g,' ').trim().slice(0,120)||'Image';
  return json(res,201,{attachment:{name,type:mime,path,url:signedUrl}});
 }catch(e){return json(res,500,{error:e.message||'Attachment upload failed'});}
};
