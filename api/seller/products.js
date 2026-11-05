const { json, requireUser, supa, getSeller, activeSeller } = require('../_seller');
function slugify(s){return String(s).toLowerCase().trim().replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'').slice(0,100)}
module.exports=async function(req,res) {
  const session=await requireUser(req,res); if(!session) return;
  try {
    const seller=await getSeller(session);
    if(!activeSeller(seller)) return json(res,403,{error:'An active ₦5,000 monthly seller subscription is required to manage products'});
    if(req.method==='GET') {
      const r=await supa('/rest/v1/products?seller_id=eq.'+encodeURIComponent(session.user.id)+'&select=*',{},true);
      if(!r.ok) throw new Error('Could not load your products');
      return json(res,200,{products:await r.json()});
    }
    if(req.method==='POST') {
      const b=typeof req.body==='string'?JSON.parse(req.body):(req.body||{});
      const title=String(b.title||'').trim(),category=String(b.category||'').trim(),description=String(b.description||'').trim(),price=Number(b.price);
      if(!title||!category||!description||!Number.isFinite(price)||price<=0) return json(res,400,{error:'Title, category, description and valid price are required'});
      const slug=slugify(b.slug||title);
      const payload={id:'seller_'+session.user.id.slice(0,8)+'_'+Date.now().toString(36),slug:slug+'-'+Date.now().toString(36),title:title.slice(0,150),category:category.slice(0,60),description:description.slice(0,1500),price,old_price:Number(b.old_price||0),rating:0,reviews:0,badge:'',options:Array.isArray(b.options)?b.options.slice(0,20):[],colors:Array.isArray(b.colors)?b.colors.slice(0,20):[],image_url:String(b.image_url||'').slice(0,1000),images:Array.isArray(b.images)?b.images.filter(x=>typeof x==='string').slice(0,12):[],stock:Math.max(0,Math.floor(Number(b.stock||0))),active:false,seller_id:session.user.id};
      const r=await supa('/rest/v1/products',{method:'POST',headers:{Prefer:'return=representation'},body:JSON.stringify(payload)},true);
      if(!r.ok) throw new Error((await r.text()).slice(0,250)||'Could not create product');
      return json(res,201,{product:(await r.json())[0]});
    }
    if(req.method==='PATCH') {
      const b=typeof req.body==='string'?JSON.parse(req.body):(req.body||{}),id=String(b.id||'');
      if(!id) return json(res,400,{error:'Product id required'});
      const allowed={};['title','category','description','price','old_price','image_url','images','options','colors'].forEach(k=>{if(b[k]!==undefined)allowed[k]=b[k]});
      const r=await supa('/rest/v1/products?id=eq.'+encodeURIComponent(id)+'&seller_id=eq.'+encodeURIComponent(session.user.id),{method:'PATCH',headers:{Prefer:'return=representation'},body:JSON.stringify(allowed)},true);
      if(!r.ok) throw new Error('Could not update product');
      const rows=await r.json();if(!rows.length)return json(res,404,{error:'Product not found'});
      return json(res,200,{product:rows[0]});
    }
    return json(res,405,{error:'Method not allowed'});
  } catch(e) { return json(res,400,{error:e.message||'Seller product action failed'}); }
};
