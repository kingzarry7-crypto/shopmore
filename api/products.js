const {json,supa}=require('./_supabase');
module.exports=async function handler(req,res){
  if(req.method!=='GET')return json(res,405,{error:'Method not allowed'});
  try{
    const r=await supa('/rest/v1/products?select=id,slug,title,category,price,old_price,rating,reviews,badge,description,options,colors,image_url,images,stock&active=eq.true&seller_id=is.null&order=created_at.desc',{},true);
    if(!r.ok)throw new Error('Product database unavailable');
    return json(res,200,{products:await r.json()});
  }catch(e){ return json(res,503,{error:e.message||'Product database unavailable'}); }
};
