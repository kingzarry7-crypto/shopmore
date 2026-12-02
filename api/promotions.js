const { json, supa } = require('./_supabase');
module.exports=async function(req,res){
 if(req.method!=='GET')return json(res,405,{error:'Method not allowed'});
 try{
  const r=await supa('/rest/v1/promotions?select=id,name,description,discount_type,discount_value,starts_at,ends_at,scope,categories,product_ids,minimum_subtotal,active&active=eq.true&order=priority.desc,created_at.asc&limit=100',{},true);
  if(!r.ok)throw new Error('Promotion list unavailable');
  const now=Date.now(),rows=await r.json();
  const promotions=rows.filter(p=>p.active===true&&(!p.starts_at||Date.parse(p.starts_at)<=now)&&(!p.ends_at||Date.parse(p.ends_at)>now));
  return json(res,200,{promotions});
 }catch(e){return json(res,200,{promotions:[]});}
};
