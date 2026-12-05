const crypto=require('crypto');
const {json,currentUser,requireAdmin,supa,SUPABASE_URL}=require('../_supabase');
const {consumeAiRateLimit,requestIp}=require('../_ai-rate-limit');
function hash(v){return crypto.createHash('sha256').update(String(v)).digest('hex')}
module.exports=async function(req,res){
 if(req.method!=='POST')return json(res,405,{error:'Method not allowed'});
 try{
  let allowed;
  try{allowed=await consumeAiRateLimit({bucket:'support_attachment',subject:requestIp(req),limit:8,windowSeconds:300});}
  catch(_){return json(res,503,{error:'Image uploads are temporarily unavailable. Please try again shortly.'});}
  if(!allowed)return json(res,429,{error:'Too many image uploads. Please wait a few minutes.'});
  const b=typeof req.body==='string'?JSON.parse(req.body):(req.body||{}),auth=await currentUser(req),id=String(b.conversationId||''),guestToken=String(b.guestToken||'');
  if(!id)return json(res,400,{error:'Conversation ID is required'});
  const base='/rest/v1/support_conversations?id=eq.'+encodeURIComponent(id);
  let owned=false,isAdmin=false;
  if(auth){const check=await supa(base+'&user_id=eq.'+encodeURIComponent(auth.user.id)+'&select=id&limit=1',{},true);if(!check.ok)throw new Error('Could not verify conversation');owned=(await check.json()).length>0;}
  if(!owned&&guestToken){const check=await supa(base+'&guest_access_hash=eq.'+encodeURIComponent(hash(guestToken))+'&select=id&limit=1',{},true);if(!check.ok)throw new Error('Could not verify conversation');owned=(await check.json()).length>0;}
  if(!owned){const admin=await requireAdmin(req,res);if(!admin)return;isAdmin=true;const check=await supa(base+'&select=id&limit=1',{},true);if(!check.ok)throw new Error('Could not verify conversation');owned=(await check.json()).length>0;}\n  if(!owned)return json(res,404,{error:'Conversation not found'});
  const mime=String(b.type||'').toLowerCase();
  const allowed=['image/jpeg','image/png','image/webp','video/mp4','video/webm','audio/mpeg','audio/mp4','audio/webm','application/pdf'];\n  if(!allowed.includes(mime))return json(res,400,{error:'Attach an image, MP4/WEBM video, audio file or PDF'});
  const raw=String(b.data||'').replace(/^data:[^,]+,/,''),buffer=Buffer.from(raw,'base64');
  if(!buffer.length||buffer.length>3*1024*1024)return json(res,413,{error:'Each attachment must be smaller than 3 MB'});
  const valid=mime==='image/jpeg'?buffer[0]===0xff&&buffer[1]===0xd8&&buffer[2]===0xff:mime==='image/png'?buffer.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])):mime==='image/webp'?buffer.toString('ascii',0,4)==='RIFF'&&buffer.toString('ascii',8,12)==='WEBP':mime==='video/mp4'?buffer.toString('ascii',4,8)==='ftyp':mime==='video/webm'?buffer.subarray(0,4).equals(Buffer.from([0x1a,0x45,0xdf,0xa3])):mime==='application/pdf'?buffer.toString('ascii',0,5)==='%PDF-':mime.startsWith('audio/');
  if(!valid)return json(res,400,{error:'The uploaded file does not match its image type'});
  const ext=({ 'image/jpeg':'jpg','image/png':'png','image/webp':'webp','video/mp4':'mp4','video/webm':'webm','audio/mpeg':'mp3','audio/mp4':'m4a','audio/webm':'weba','application/pdf':'pdf'})[mime];
  const path=id+'/'+crypto.randomUUID()+'.'+ext;
  const saved=await supa('/storage/v1/object/support-attachments/'+path,{method:'POST',headers:{'Content-Type':mime,'x-upsert':'false'},body:buffer},true);
  if(!saved.ok)throw new Error('Could not upload attachment');
  const signed=await supa('/storage/v1/object/sign/support-attachments/'+path,{method:'POST',body:JSON.stringify({expiresIn:86400})},true);
  if(!signed.ok)throw new Error('Attachment uploaded but could not create a secure preview');
  const result=await signed.json();
  let signedPath=String(result.signedURL||result.signedUrl||'');
  if(signedPath.startsWith('/object/'))signedPath='/storage/v1'+signedPath;
  const signedUrl=/^https?:\/\//i.test(signedPath)?signedPath:SUPABASE_URL+signedPath;
  return json(res,201,{attachment:{name:String(b.name||'Attachment').slice(0,120),type:mime,path,url:signedUrl,uploadedBy:isAdmin?'admin':'customer'}});
 }catch(e){return json(res,500,{error:e.message||'Attachment upload failed'});}
};
