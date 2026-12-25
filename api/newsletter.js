const {json,supa}=require('./_supabase');

module.exports=async function(req,res){
 if(req.method!=='POST')return json(res,405,{error:'Method not allowed'});
 try{
  const b=typeof req.body==='string'?JSON.parse(req.body):(req.body||{});
  const email=String(b.email||'').trim().toLowerCase();
  if(!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email))return json(res,400,{error:'Enter a valid email address'});
  const body=JSON.stringify({email});
  let r;
  try{r=await supa('/rest/v1/newsletter_subscribers',{method:'POST',headers:{Prefer:'return=minimal'},body},true)}catch(_e){r=null}
  if(!r||!r.ok)r=await supa('/rest/v1/newsletter_subscribers',{method:'POST',headers:{Prefer:'return=minimal'},body},false);
  if(!r.ok){
   const raw=await r.text();
   if(r.status===409)return json(res,200,{ok:true,alreadySubscribed:true});
   return json(res,503,{error:'Newsletter signup is temporarily unavailable. Please try again later.'});
  }
  return json(res,200,{ok:true});
 }catch(e){return json(res,503,{error:'Newsletter signup is temporarily unavailable. Please try again later.'});}
};
