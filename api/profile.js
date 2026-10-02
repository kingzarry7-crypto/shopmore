const {json,requireUser,supa}=require('./_supabase');
module.exports=async function handler(req,res){
  const session=await requireUser(req,res);if(!session)return;
  if(req.method!=='PATCH')return json(res,405,{error:'Method not allowed'});
  try{
    const body=typeof req.body==='string'?JSON.parse(req.body):(req.body||{}),updates={};
    if(body.full_name!==undefined)updates.full_name=String(body.full_name||'').trim().slice(0,120);
    if(body.marketing_opt_in!==undefined)updates.marketing_opt_in=Boolean(body.marketing_opt_in);
    if(!Object.keys(updates).length)return json(res,400,{error:'No editable fields supplied'});
    const r=await supa(`/rest/v1/profiles?id=eq.${encodeURIComponent(session.user.id)}`,{method:'PATCH',headers:{Prefer:'return=representation'},body:JSON.stringify(updates)},true);
    if(!r.ok)throw new Error(await r.text());
    return json(res,200,{profile:(await r.json())[0]||null});
  }catch(e){return json(res,400,{error:e.message||'Profile update failed'});}
};
