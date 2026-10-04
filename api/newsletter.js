const {json,supa}=require('./_supabase');

module.exports=async function(req,res){
 if(req.method!=='POST')return json(res,405,{error:'Method not allowed'});
 try{
  const b=typeof req.body==='string'?JSON.parse(req.body):(req.body||{});
  const email=String(b.email||'').trim().toLowerCase();
  if(!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email))return json(res,400,{error:'Enter a valid email address'});
  const r=await supa('/rest/v1/newsletter_subscribers',{method:'POST',headers:{Prefer:'resolution=merge-duplicates,return=minimal'},body:JSON.stringify({email})},true);
  if(!r.ok)throw new Error('Could not subscribe right now');
  return json(res,200,{ok:true});
 }catch(e){return json(res,400,{error:e.message||'Subscription failed'});}
};
