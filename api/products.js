const {json,supa}=require('./_supabase');
module.exports=async function handler(req,res){
  if(req.method!=='GET')return json(res,405,{error:'Method not allowed'});
  try{
    const r=await supa('/rest/v1/products?select=id,slug,title,category,price,old_price,rating,reviews,badge,description,options,colors,image_url,images,stock,seller_id&active=eq.true&order=created_at.desc',{},true);
    if(!r.ok)throw new Error('Product database unavailable');
    const products=await r.json();
    const sellerIds=Array.from(new Set(products.map(function(p){return p.seller_id;}).filter(Boolean)));
    if(!sellerIds.length)return json(res,200,{products});
    const q=sellerIds.map(function(id){return '"'+String(id).replace(/"/g,'')+'"';}).join(',');
    const sr=await supa('/rest/v1/seller_accounts?user_id=in.('+encodeURIComponent(q)+')&select=user_id,seller_status,subscription_status,current_period_end',{},true);
    if(!sr.ok)throw new Error('Seller availability could not be verified');
    const active=new Set((await sr.json()).filter(function(s){return s.seller_status==='active'&&s.subscription_status==='active'&&s.current_period_end&&Date.parse(s.current_period_end)>Date.now();}).map(function(s){return s.user_id;}));
    return json(res,200,{products:products.filter(function(p){return !p.seller_id||active.has(p.seller_id);})});
  }catch(e){
    return json(res,503,{error:e.message||'Product database unavailable'});
  }
};
