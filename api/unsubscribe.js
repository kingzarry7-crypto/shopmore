const crypto=require('node:crypto');
const {json,supa,SERVICE_KEY}=require('./_supabase');

function verifyToken(token){
 if(!SERVICE_KEY)return null;
 const parts=String(token||'').split('.');
 if(parts.length!==2||parts.some(part=>!part))return null;
 const expected=crypto.createHmac('sha256',SERVICE_KEY).update(parts[0]).digest();
 let supplied;try{supplied=Buffer.from(parts[1],'base64url')}catch{return null}
 if(supplied.length!==expected.length||!crypto.timingSafeEqual(supplied,expected))return null;
 let payload;try{payload=JSON.parse(Buffer.from(parts[0],'base64url').toString('utf8'))}catch{return null}
 const email=String(payload.email||'').trim().toLowerCase();
 if(!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)||!Number.isFinite(payload.exp)||payload.exp<Date.now())return null;
 return email;
}
function page(res,status,title,message,form){
 const html='<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>'+title+' · ShopMore</title><body style="margin:0;background:#f5f7f6;font:16px/1.6 system-ui;color:#17211d"><main style="max-width:520px;margin:12vh auto;padding:28px;background:#fff;border:1px solid #e5e7eb;border-radius:16px"><h1 style="font-size:24px">ShopMore email preferences</h1><p>'+message+'</p>'+form+'</main></body></html>';
 res.status(status);res.setHeader('Content-Type','text/html; charset=utf-8');res.setHeader('Cache-Control','no-store');return res.end(html);
}
module.exports=async function(req,res){
 const token=String(req.query&&req.query.token||'');
 const email=verifyToken(token);
 if(!email)return page(res,400,'Invalid link','This unsubscribe link is invalid or has expired. You can manage your email preferences from your ShopMore account.','');
 if(req.method==='GET'){
  return page(res,200,'Confirm unsubscribe','Confirm below to stop receiving promotional emails from ShopMore. You will still receive important order and account messages.','<form method="post" action="/api/unsubscribe?token='+encodeURIComponent(token)+'"><button style="border:0;border-radius:8px;padding:12px 18px;background:#147a5a;color:#fff;font-weight:700">Unsubscribe from marketing emails</button></form>');
 }
 if(req.method!=='POST')return page(res,405,'Method not allowed','This link only supports the unsubscribe confirmation.','');
 try{
  const r=await supa('/rest/v1/profiles?email=eq.'+encodeURIComponent(email),{method:'PATCH',headers:{Prefer:'return=minimal'},body:JSON.stringify({marketing_opt_in:false})},true);
  if(!r.ok)throw new Error('Preference update failed ('+r.status+').');
  const newsletter=await supa('/rest/v1/newsletter_subscribers?email=eq.'+encodeURIComponent(email),{method:'DELETE',headers:{Prefer:'return=minimal'}},true);
  if(!newsletter.ok)throw new Error('Newsletter preference update failed ('+newsletter.status+').');
  return page(res,200,'You are unsubscribed','Your email address has been removed from ShopMore promotional campaigns. Important order and account emails may still be sent.','');
 }catch(error){return page(res,503,'Could not update preferences','We could not update your email preference right now. Please try again later.','');}
};
