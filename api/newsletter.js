const {json,supa}=require('./_supabase');

module.exports=async function(req,res){
 if(req.method!=='POST')return json(res,405,{error:'Method not allowed'});
 try{
  const b=typeof req.body==='string'?JSON.parse(req.body):(req.body||{});
  const email=String(b.email||'').trim().toLowerCase();
  if(!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email))return json(res,400,{error:'Enter a valid email address'});
  const body=JSON.stringify({email});
  let r;
  try{r=await supa('/rest/v1/newsletter_subscribers',{method:'POST',headers:{Prefer:'resolution=merge-duplicates,return=minimal'},body},true)}catch(_e){r=null}
  if(!r||!r.ok)r=await supa('/rest/v1/newsletter_subscribers',{method:'POST',headers:{Prefer:'resolution=merge-duplicates,return=minimal'},body},false);
  if(!r.ok){
   const raw=await r.text();
   if(r.status===409)return json(res,200,{ok:true,alreadySubscribed:true});
   throw new Error(raw.slice(0,300)||'Could not subscribe right now');
  }
  return json(res,200,{ok:true});
 }catch(e){return json(res,400,{error:e.message||'Subscription failed'});}
};
