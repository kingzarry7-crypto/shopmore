const { json, supa } = require('./_supabase');
module.exports=async function(req,res){
 if(req.method!=='GET')return json(res,405,{error:'Method not allowed'});
 try{
  const now=new Date().toISOString();
  const path='/rest/v1/promotions?select=id,name,description,discount_type,discount_value,ends_at,scope&active=eq.true&or=(starts_at.is.null,starts_at.lte.'+encodeURIComponent(now)+')&or=(ends_at.is.null,ends_at.gt.'+encodeURIComponent(now)+')&order=priority.desc,created_at.asc&limit=5';
  const r=await supa(path,{},true);if(!r.ok)throw new Error('Promotion list unavailable');
  return json(res,200,{promotions:await r.json()});
 }catch(e){return json(res,200,{promotions:[]});}
};
