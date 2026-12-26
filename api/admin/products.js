const {json,requireAdmin,supa}=require('../_supabase');
function slugify(s){return String(s).toLowerCase().trim().replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'').slice(0,100)}
function normalizeVariants(variants,productId,title){
 if(!Array.isArray(variants)||variants.length>100)throw new Error('A product can have at most 100 variants');
 return variants.map((raw,index)=>{
  const attributes=raw&&raw.attributes&&typeof raw.attributes==='object'&&!Array.isArray(raw.attributes)?raw.attributes:{};
  if(!Object.keys(attributes).length)throw new Error('Each variant needs at least one option');
  const price=Number(raw.price),oldPrice=Number(raw.old_price||0),stock=Number(raw.stock);
  if(!Number.isFinite(price)||price<=0)throw new Error('Every variant needs a valid price greater than zero');
  if(!Number.isFinite(oldPrice)||oldPrice<0||(oldPrice>0&&oldPrice<=price))throw new Error('Variant original price must be zero or greater than the sale price');
  if(!Number.isInteger(stock)||stock<0||stock>1000000)throw new Error('Variant stock must be a whole number from 0 to 1,000,000');
  const sku=String(raw.sku||('VAR-'+slugify(title)+'-'+Object.values(attributes).map(slugify).join('-')+'-'+index)).slice(0,100);
  return {product_id:productId,sku,attributes,price,old_price:oldPrice,stock,active:raw.active!==false,sort_order:index};
 });
}
function normalizeProductDelivery(body, required) {
 const origin = String(body.shipping_origin || '').trim().toLowerCase();
 const deliveryValuesPresent = Boolean(origin || String(body.estimated_delivery_days ?? '').trim() || String(body.product_delivery_fee ?? '').trim());
 if (!deliveryValuesPresent && !required) return {};
 if (!['nigeria','overseas'].includes(origin)) throw new Error('Choose whether this product ships from Nigeria or overseas');
 const rawDays = body.estimated_delivery_days === '' || body.estimated_delivery_days == null ? (origin === 'overseas' ? 10 : 3) : Number(body.estimated_delivery_days);
 if (!Number.isInteger(rawDays) || rawDays < 1 || rawDays > 90) throw new Error('Estimated delivery must be a whole number from 1 to 90 days');
 const rawFee = body.product_delivery_fee === '' || body.product_delivery_fee == null ? null : Number(body.product_delivery_fee);
 if (rawFee !== null && (!Number.isSafeInteger(rawFee) || rawFee < 0 || rawFee > 100000000)) throw new Error('Product delivery fee must be a valid NGN amount');
 return { shipping_origin: origin, estimated_delivery_days: rawDays, product_delivery_fee: rawFee };
}
function normalizeSizeChart(value) {
 if(value==null||value==='')return {unit:'cm',sizes:[]};
 let chart=value;
 if(typeof chart==='string'){try{chart=JSON.parse(chart)}catch{throw new Error('Size chart must be valid JSON')}}
 if(!chart||typeof chart!=='object'||Array.isArray(chart))throw new Error('Size chart must be an object with a sizes array');
 const unit=String(chart.unit||'cm').toLowerCase();
 if(!['cm','in'].includes(unit))throw new Error('Size chart unit must be cm or in');
 if(!Array.isArray(chart.sizes)||chart.sizes.length>30)throw new Error('Add between 1 and 30 size rows');
 const sizes=chart.sizes.map((row,index)=>{
  const label=String(row.label||row.size||'').trim().slice(0,30);
  if(!label)throw new Error('Size chart row '+(index+1)+' needs a size label');
  const normalized={label};
  for(const key of ['bust','waist','hips']){
   const range=row[key];
   if(!Array.isArray(range)||range.length!==2)throw new Error('Size '+label+' needs '+key+' minimum and maximum');
   const min=Number(range[0]),max=Number(range[1]);
   if(!Number.isFinite(min)||!Number.isFinite(max)||min<=0||max<min||max>300)throw new Error('Size '+label+' has an invalid '+key+' range');
   normalized[key]=[min,max];
  }
  return normalized;
 });
 return {unit,sizes};
}
function validateManualSalesCount(value){const count=Number(value??0);if(!Number.isInteger(count)||count<0||count>1000000)throw new Error('Manual sold count must be a whole number from 0 to 1,000,000');return count}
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
   const stock=Number(b.stock??0);if(!Number.isInteger(stock)||stock<0||stock>1000000)throw new Error('Opening stock must be a whole number from 0 to 1,000,000');const delivery=normalizeProductDelivery(b,true);const sizeChart=normalizeSizeChart(b.size_chart);const payload={id:String(b.id||('p_'+Date.now().toString(36))),slug:slugify(b.slug||title),title:title.slice(0,150),category:category.slice(0,60),brand:String(b.brand||'').trim().slice(0,80),description:description.slice(0,1500),price,old_price:Number(b.old_price||0),manual_sales_count:validateManualSalesCount(b.manual_sales_count),rating:Number(b.rating||0),reviews:Number(b.reviews||0),badge:String(b.badge||'').slice(0,40),options:Array.isArray(b.options)?b.options.slice(0,20):[],colors:Array.isArray(b.colors)?b.colors.slice(0,20):[],size_chart:sizeChart,image_url:String(b.image_url||'').slice(0,1000),images:Array.isArray(b.images)?b.images.filter(x=>typeof x==='string').slice(0,12):[],stock,active:b.active!==false,...delivery};
   const r=await supa('/rest/v1/products',{method:'POST',headers:{Prefer:'return=representation'},body:JSON.stringify(payload)},true);if(!r.ok)throw new Error(await r.text());const product=(await r.json())[0];
   if(Array.isArray(b.variants)&&b.variants.length){
    const variants=normalizeVariants(b.variants,product.id,product.title);
    const vr=await supa('/rest/v1/product_variants',{method:'POST',headers:{Prefer:'return=representation'},body:JSON.stringify(variants)},true);
    if(!vr.ok){await supa('/rest/v1/products?id=eq.'+encodeURIComponent(product.id),{method:'DELETE'},true);throw new Error('Product saved but its options could not be created: '+(await vr.text()).slice(0,220))}
    product.variants=await vr.json();
   }else product.variants=[];
   return json(res,201,{product});
  }
  if(req.method==='DELETE'){
   const b=typeof req.body==='string'?JSON.parse(req.body):(req.body||{}),ids=Array.isArray(b.ids)?Array.from(new Set(b.ids.map(x=>String(x||'').trim()).filter(Boolean))):[];
   if(!ids.length||ids.length>500)throw new Error('Select between 1 and 500 sold-out products');
   const idFilter='in.('+ids.map(id=>encodeURIComponent(id)).join(',')+')';
   const pr=await supa('/rest/v1/products?select=id,stock&id='+idFilter,{},true);
   if(!pr.ok)throw new Error('Could not verify selected products');
   const products=await pr.json();
   if(products.length!==ids.length)throw new Error('One or more selected products no longer exist; refresh the inventory list');
   const vr=await supa('/rest/v1/product_variants?select=product_id,stock,active&product_id='+idFilter,{},true);
   if(!vr.ok)throw new Error('Could not verify product option stock');
   const variants=await vr.json(),byProduct=new Map();
   for(const variant of variants){if(variant.active!==false){const key=String(variant.product_id);if(!byProduct.has(key))byProduct.set(key,[]);byProduct.get(key).push(variant)}}
   const notSoldOut=products.filter(product=>{const active=byProduct.get(String(product.id))||[];return active.length?active.some(v=>Number(v.stock)>0):Number(product.stock)>0});
   if(notSoldOut.length)throw new Error('Deletion stopped: selected product stock has changed. Refresh and try again.');
   // Keep order history intact: products referenced by order_items are archived, not deleted.
   const orderItems=await supa('/rest/v1/order_items?select=product_id&product_id='+idFilter+'&limit=10000',{},true);
   if(!orderItems.ok)throw new Error('Could not check whether selected products appear in customer orders');
   const referencedIds=new Set((await orderItems.json()).map(item=>String(item.product_id)));
   const archivedIds=ids.filter(id=>referencedIds.has(id));
   const deletableIds=ids.filter(id=>!referencedIds.has(id));
   if(archivedIds.length){
    const archiveFilter='in.('+archivedIds.map(id=>encodeURIComponent(id)).join(',')+')';
    const archive=await supa('/rest/v1/products?id='+archiveFilter,{method:'PATCH',headers:{Prefer:'return=representation'},body:JSON.stringify({active:false})},true);
    if(!archive.ok)throw new Error('Could not safely archive products that are part of customer orders: '+(await archive.text()).slice(0,220));
   }
   let deletedCount=0;
   if(deletableIds.length){
    const deletableFilter='in.('+deletableIds.map(id=>encodeURIComponent(id)).join(',')+')';
    const deleteProducts=await supa('/rest/v1/products?id='+deletableFilter,{method:'DELETE',headers:{Prefer:'return=representation'}},true);
    if(!deleteProducts.ok){
     const detail=await deleteProducts.text();
     // A concurrent order may have been created after the reference check. Preserve history by archiving rather than failing.
     if(/23503|foreign key constraint/i.test(detail)){
      const fallback=await supa('/rest/v1/products?id='+deletableFilter,{method:'PATCH',headers:{Prefer:'return=representation'},body:JSON.stringify({active:false})},true);
      if(!fallback.ok)throw new Error('Could not delete or safely archive products linked to customer orders: '+(await fallback.text()).slice(0,220));
      return json(res,200,{deleted:0,archived:archivedIds.length+deletableIds.length});
     }
     throw new Error('Product deletion failed: '+detail.slice(0,220));
    }
    const deleted=await deleteProducts.json().catch(()=>[]);
    deletedCount=Array.isArray(deleted)?deleted.length:deletableIds.length;
   }
   return json(res,200,{deleted:deletedCount,archived:archivedIds.length});
  }
  if(req.method==='PATCH'){
   const b=typeof req.body==='string'?JSON.parse(req.body):(req.body||{}),id=String(b.id||'');if(!id)throw new Error('Product id required');
   if(Object.prototype.hasOwnProperty.call(b,'stock'))throw new Error('Use the audited inventory adjustment action to change existing stock');
   if(Object.prototype.hasOwnProperty.call(b,'low_stock_threshold'))throw new Error('Use the audited inventory adjustment action to change the low-stock threshold');
   if(Object.prototype.hasOwnProperty.call(b,'manual_sales_count'))b.manual_sales_count=validateManualSalesCount(b.manual_sales_count);
   const delivery=normalizeProductDelivery(b,false);if(Object.keys(delivery).length)Object.assign(b,delivery);else{delete b.shipping_origin;delete b.estimated_delivery_days;delete b.product_delivery_fee;}
   if(b.price!==undefined||b.old_price!==undefined){
    const currentResponse=await supa('/rest/v1/products?id=eq.'+encodeURIComponent(id)+'&select=price,old_price',{},true);
    if(!currentResponse.ok)throw new Error('Could not load current product pricing');
    const current=(await currentResponse.json())[0];if(!current)return json(res,404,{error:'Product not found'});
    const nextPrice=b.price===undefined?Number(current.price):Number(b.price);
    if(!Number.isFinite(nextPrice)||nextPrice<=0)throw new Error('Product price must be greater than zero');
    validateSalePrice(nextPrice,b.old_price===undefined?current.old_price:b.old_price);
   }
   if(b.size_chart!==undefined)b.size_chart=normalizeSizeChart(b.size_chart);const incomingVariants=Array.isArray(b.variants)?b.variants:null;
   const variantStockReason=String(b.variant_stock_reason||'').trim();
   delete b.variants;delete b.variant_stock_reason;
   delete b.id;delete b.created_at;delete b.updated_at;
   if(b.slug)b.slug=slugify(b.slug);if(b.price!==undefined){b.price=Number(b.price);if(!Number.isFinite(b.price)||b.price<=0)throw new Error('Product price must be greater than zero')};if(b.old_price!==undefined)b.old_price=Number(b.old_price);if(b.stock!==undefined)b.stock=Math.max(0,Math.floor(Number(b.stock)));if(b.active!==undefined)b.active=Boolean(b.active);if(b.title!==undefined)b.title=String(b.title).slice(0,150);if(b.category!==undefined)b.category=String(b.category).slice(0,60);if(b.brand!==undefined)b.brand=String(b.brand).trim().slice(0,80);if(b.description!==undefined)b.description=String(b.description).slice(0,1500);if(b.options!==undefined)b.options=Array.isArray(b.options)?b.options.slice(0,20):[];if(b.colors!==undefined)b.colors=Array.isArray(b.colors)?b.colors.slice(0,20):[];if(b.image_url!==undefined)b.image_url=String(b.image_url).slice(0,1000);if(b.images!==undefined)b.images=Array.isArray(b.images)?b.images.filter(x=>typeof x==='string').slice(0,12):[];
   const r=await supa(`/rest/v1/products?id=eq.${encodeURIComponent(id)}`,{method:'PATCH',headers:{Prefer:'return=representation'},body:JSON.stringify(b)},true);if(!r.ok)throw new Error(await r.text());const product=(await r.json())[0];
   if(incomingVariants){
    if(incomingVariants.length>100)throw new Error('A product can have at most 100 variants');
    const currentResponse=await supa('/rest/v1/product_variants?select=*&product_id=eq.'+encodeURIComponent(id),{},true);
    if(!currentResponse.ok)throw new Error('Could not load existing product options');
    const currentVariants=await currentResponse.json();
    const currentById=new Map(currentVariants.map(v=>[String(v.id),v]));
    for(let index=0;index<incomingVariants.length;index++){
     const raw=incomingVariants[index]||{};
     const attributes=raw.attributes&&typeof raw.attributes==='object'&&!Array.isArray(raw.attributes)?raw.attributes:{};
     if(!Object.keys(attributes).length)throw new Error('Each variant needs at least one option, such as Storage=128GB or Colour=Black');
     const price=Number(raw.price),oldPrice=Number(raw.old_price||0),stock=Number(raw.stock);
     if(!Number.isFinite(price)||price<=0)throw new Error('Every variant needs a valid price greater than zero');
     if(!Number.isFinite(oldPrice)||oldPrice<0||(oldPrice>0&&oldPrice<=price))throw new Error('Variant original price must be zero or greater than the sale price');
     if(!Number.isInteger(stock)||stock<0||stock>1000000)throw new Error('Variant stock must be a whole number from 0 to 1,000,000');
     const sku=String(raw.sku||('VAR-'+slugify(product.title)+'-'+Object.values(attributes).map(slugify).join('-')+'-'+index)).slice(0,100);
     const active=raw.active!==false;
     if(raw.id){
      const existing=currentById.get(String(raw.id));
      if(!existing)throw new Error('A selected option does not belong to this product');
      const update={sku,attributes,price,old_price:oldPrice,active,sort_order:index};
      const ur=await supa('/rest/v1/product_variants?id=eq.'+encodeURIComponent(existing.id)+'&product_id=eq.'+encodeURIComponent(id),{method:'PATCH',headers:{Prefer:'return=minimal'},body:JSON.stringify(update)},true);
      if(!ur.ok)throw new Error('Could not update variant '+sku+': '+(await ur.text()).slice(0,180));
      const delta=stock-Number(existing.stock||0);
      if(delta){
       if(variantStockReason.length<3)throw new Error('Enter a reason for every variant stock change');
       const ar=await supa('/rest/v1/rpc/adjust_product_variant_inventory',{method:'POST',headers:{Prefer:'return=representation'},body:JSON.stringify({p_variant_id:existing.id,p_quantity_delta:delta,p_reason:variantStockReason,p_adjusted_by:admin.user.id,p_adjusted_by_email:String(admin.user.email||'').toLowerCase()})},true);
       if(!ar.ok)throw new Error('Could not adjust stock for '+sku+': '+(await ar.text()).slice(0,180));
      }
     }else{
      const insert={product_id:id,sku,attributes,price,old_price:oldPrice,stock,active,sort_order:index};
      const ir=await supa('/rest/v1/product_variants',{method:'POST',headers:{Prefer:'return=minimal'},body:JSON.stringify(insert)},true);
      if(!ir.ok)throw new Error('Could not create variant '+sku+': '+(await ir.text()).slice(0,180));
     }
    }
    const finalVariants=await supa('/rest/v1/product_variants?select=*&product_id=eq.'+encodeURIComponent(id)+'&order=sort_order.asc',{},true);
    if(!finalVariants.ok)throw new Error('Product was saved but options could not be reloaded');
    product.variants=await finalVariants.json();
   }
   return json(res,200,{product});
  }
  return json(res,405,{error:'Method not allowed'});
 }catch(e){return json(res,400,{error:e.message||'Product action failed'})}
};
