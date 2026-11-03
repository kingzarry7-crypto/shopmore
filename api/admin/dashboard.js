const {json,requireAdmin,supa}=require('../_supabase');
module.exports=async function(req,res){
 const admin=await requireAdmin(req,res);if(!admin)return;if(req.method!=='GET')return json(res,405,{error:'Method not allowed'});
 try{
  const specs=[
   ['orders','/rest/v1/orders?select=*,order_items(*)&order=created_at.desc&limit=200'],
   ['products','/rest/v1/products?select=*&order=created_at.desc&limit=500'],
   ['users','/rest/v1/profiles?select=id,email,phone,full_name,role,marketing_opt_in,created_at&order=created_at.desc&limit=1000'],
   ['messages','/rest/v1/messages?select=*&order=created_at.desc&limit=200']
  ];
  const out={};
  for(const [name,path] of specs){
   const r=await supa(path,{},true);
   const raw=await r.text();
   if(!r.ok) throw new Error(name+' query failed ('+r.status+'): '+raw.slice(0,300));
   try{out[name]=raw?JSON.parse(raw):[];}catch(e){throw new Error(name+' response was not valid JSON: '+raw.slice(0,300));}
  }
  return json(res,200,out);
 }catch(e){return json(res,500,{error:e.message||'Admin data unavailable'});}
};
