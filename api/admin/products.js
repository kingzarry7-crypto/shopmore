const {json,requireAdmin,supa}=require('../_supabase');
function slugify(s){return String(s).toLowerCase().trim().replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'').slice(0,100)}
function validateSalePrice(price, oldPrice) {
 const previous=Number(oldPrice||0),current=Number(price);
 if(!Number.isFinite(previous)||previous<0)throw new Error('Old price must be zero or a valid positive amount');
 if(previous>0&&previous<=current)throw new Error('Old price must be greater than the sale price');
}
module.exports=async function(req,res){
 const admin=await requireAdmin(req,res);if(!admin)return;
 try{
  if(req.method==='POST'){
   const b=typeof req.body==='string'?JSON.parse(req.body):(req.body||{}),title=String(b.title||'').trim(),category=String(b.category||'').trim(),description=String(b.description||'').trim(),price=Number(b.price);
   if(!title||!category||!description||!(price>0))throw new Error('Title, category, description and valid price are required');
   validateSalePrice(price,b.old_price);
   const stock=Number(b.stock??0);if(!Number.isInteger(stock)||stock<0||stock>1000000)throw new Error('Opening stock must be a whole number from 0 to 1,000,000');const payload={id:String(b.id||('p_'+Date.now().toString(36))),slug:slugify(b.slug||title),title:title.slice(0,150),category:category.slice(0,60),description:description.slice(0,1500),price,old_price:Number(b.old_price||0),rating:Number(b.rating||0),reviews:Number(b.reviews||0),badge:String(b.badge||'').slice(0,40),options:Array.isArray(b.options)?b.options.slice(0,20):[],colors:Array.isArray(b.colors)?b.colors.slice(0,20):[],image_url:String(b.image_url||'').slice(0,1000),images:Array.isArray(b.images)?b.images.filter(x=>typeof x==='string').slice(0,12):[],stock,active:b.active!==false};
   const r=await supa('/rest/v1/products',{method:'POST',headers:{Prefer:'return=representation'},body:JSON.stringify(payload)},true);if(!r.ok)throw new Error(await r.text());return json(res,201,{product:(await r.json())[0]});
  }
  if(req.method==='PATCH'){
   const b=typeof req.body==='string'?JSON.parse(req.body):(req.body||{}),id=String(b.id||'');if(!id)throw new Error('Product id required');
   if(Object.prototype.hasOwnProperty.call(b,'stock'))throw new Error('Use the audited inventory adjustment action to change existing stock');
   if(Object.prototype.hasOwnProperty.call(b,'low_stock_threshold'))throw new Error('Use the audited inventory adjustment action to change the low-stock threshold');
   if(b.price!==undefined||b.old_price!==undefined){
    const currentResponse=await supa('/rest/v1/products?id=eq.'+encodeURIComponent(id)+'&select=price,old_price',{},true);
    if(!currentResponse.ok)throw new Error('Could not load current product pricing');
    const current=(await currentResponse.json())[0];if(!current)return json(res,404,{error:'Product not found'});
    const nextPrice=b.price===undefined?Number(current.price):Number(b.price);
    if(!Number.isFinite(nextPrice)||nextPrice<=0)throw new Error('Product price must be greater than zero');
    validateSalePrice(nextPrice,b.old_price===undefined?current.old_price:b.old_price);
   }
   delete b.id;delete b.created_at;delete b.updated_at;
   if(b.slug)b.slug=slugify(b.slug);if(b.price!==undefined){b.price=Number(b.price);if(!Number.isFinite(b.price)||b.price<=0)throw new Error('Product price must be greater than zero')};if(b.old_price!==undefined)b.old_price=Number(b.old_price);if(b.stock!==undefined)b.stock=Math.max(0,Math.floor(Number(b.stock)));if(b.active!==undefined)b.active=Boolean(b.active);if(b.title!==undefined)b.title=String(b.title).slice(0,150);if(b.category!==undefined)b.category=String(b.category).slice(0,60);if(b.description!==undefined)b.description=String(b.description).slice(0,1500);if(b.options!==undefined)b.options=Array.isArray(b.options)?b.options.slice(0,20):[];if(b.colors!==undefined)b.colors=Array.isArray(b.colors)?b.colors.slice(0,20):[];if(b.image_url!==undefined)b.image_url=String(b.image_url).slice(0,1000);if(b.images!==undefined)b.images=Array.isArray(b.images)?b.images.filter(x=>typeof x==='string').slice(0,12):[];
   const r=await supa(`/rest/v1/products?id=eq.${encodeURIComponent(id)}`,{method:'PATCH',headers:{Prefer:'return=representation'},body:JSON.stringify(b)},true);if(!r.ok)throw new Error(await r.text());return json(res,200,{product:(await r.json())[0]});
  }
  return json(res,405,{error:'Method not allowed'});
 }catch(e){return json(res,400,{error:e.message||'Product action failed'})}
};
