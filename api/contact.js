const {json,supa}=require('./_supabase');

module.exports=async function(req,res){
 if(req.method!=='POST')return json(res,405,{error:'Method not allowed'});
 try{
  const b=typeof req.body==='string'?JSON.parse(req.body):(req.body||{});
  const full_name=String(b.fullName||'').trim();
  const email=String(b.email||'').trim().toLowerCase();
  const subject=String(b.subject||'').trim();
  const message=String(b.message||'').trim();
  if(!full_name||!email||!subject||!message)return json(res,400,{error:'All fields are required'});
  if(!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email))return json(res,400,{error:'Enter a valid email address'});
  if(full_name.length>120||email.length>254||subject.length>200||message.length>5000)return json(res,400,{error:'One or more fields are too long'});
  let r;try{r=await supa('/rest/v1/contact_messages',{method:'POST',headers:{Prefer:'return=minimal'},body:JSON.stringify({full_name,email,subject,message})},true)}catch(_e){r=null}if(!r||!r.ok)r=await supa('/rest/v1/contact_messages',{method:'POST',headers:{Prefer:'return=minimal'},body:JSON.stringify({full_name,email,subject,message})},false);
  if(!r.ok)throw new Error('Could not save your message');
  const key=process.env.RESEND_API_KEY,from=process.env.EMAIL_FROM,to=process.env.CONTACT_TO_EMAIL||String(process.env.ADMIN_EMAILS||'').split(',')[0].trim();
  let emailed=false;
  if(key&&from&&to){
   const rr=await fetch('https://api.resend.com/emails',{method:'POST',headers:{Authorization:`Bearer ${key}`,'Content-Type':'application/json'},body:JSON.stringify({from,to,reply_to:email,subject:`Shop More contact: ${subject}`,html:`<div style="font-family:Arial,sans-serif;line-height:1.7"><h2>New Shop More contact message</h2><p><b>Name:</b> ${esc(full_name)}</p><p><b>Email:</b> ${esc(email)}</p><p><b>Subject:</b> ${esc(subject)}</p><p style="white-space:pre-wrap">${esc(message)}</p></div>`})});
   emailed=rr.ok;
  }
  return json(res,200,{ok:true,emailed});
 }catch(e){return json(res,400,{error:e.message||'Could not send message'});}
};
function esc(s){return String(s).replace(/[&<>'"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#39;','"':'&quot;'}[c]));}
