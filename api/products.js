const {json,supa}=require('./_supabase');const fallback=require('./_catalog');
module.exports=async function handler(req,res){
  if(req.method!=='GET')return json(res,405,{error:'Method not allowed'});
  try{
    const r=await supa('/rest/v1/products?select=id,slug,title,category,price,old_price,rating,reviews,badge,description,options,colors,image_url,stock&active=eq.true&order=created_at.desc',{},true);
    if(!r.ok)throw new Error('Product database unavailable');
    return json(res,200,{products:await r.json()});
  }catch{return json(res,200,{products:Object.entries(fallback.PRODUCTS).map(([id,p])=>({id,slug:id,title:p.title,category:'',price:p.price,old_price:null,rating:4.7,reviews:0,badge:'',description:'',options:[],colors:[],image_url:`/products/${id}.svg`,stock:0}))});}
};
