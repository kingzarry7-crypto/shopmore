const {json,supa}=require('./_supabase');
function aggregateProductSales(products, orders) {
  const counts = new Map();
  (Array.isArray(orders) ? orders : []).forEach(order => {
    if (!order || order.payment_status !== 'paid' ||
        ['cancelled', 'failed', 'refunded'].includes(String(order.status || '').toLowerCase())) return;
    (Array.isArray(order.order_items) ? order.order_items : []).forEach(item => {
      const id = String(item && item.product_id || '');
      const quantity = Number(item && item.quantity);
      if (!id || !Number.isSafeInteger(quantity) || quantity <= 0) return;
      counts.set(id, (counts.get(id) || 0) + quantity);
    });
  });
  return (Array.isArray(products) ? products : []).map(product => ({
    ...product,
    sales_count: counts.get(String(product.id)) || 0
  }));
}

module.exports=async function handler(req,res){
  if(req.method!=='GET')return json(res,405,{error:'Method not allowed'});
  try{
    const r=await supa('/rest/v1/products?select=id,slug,title,category,price,old_price,rating,reviews,badge,description,options,colors,image_url,images,stock&active=eq.true&seller_id=is.null&order=created_at.desc',{},true);
    if(!r.ok)throw new Error('Product database unavailable');
    const products=await r.json();
    if(products.length){
      const ids=products.map(product=>String(product.id)).map(id=>'"'+id.replace(/"/g,'')+'"').join(',');
      const variantsResponse=await supa('/rest/v1/product_variants?select=id,product_id,sku,attributes,price,stock,low_stock_threshold,active,sort_order&product_id=in.('+encodeURIComponent(ids)+')&active=eq.true&order=sort_order.asc',{},true);
      if(!variantsResponse.ok)throw new Error('Product options are temporarily unavailable');
      const variants=await variantsResponse.json();
      const byProduct=new Map();
      variants.forEach(variant=>{const list=byProduct.get(variant.product_id)||[];list.push(variant);byProduct.set(variant.product_id,list)});
      products.forEach(product=>{product.variants=byProduct.get(product.id)||[]});
    }else{
      products.forEach(product=>{product.variants=[]});
    }
    let orders=[];
    try {
      const sales=await supa('/rest/v1/orders?select=payment_status,status,order_items(product_id,quantity)&payment_status=eq.paid&status=not.in.(cancelled,failed,refunded)&limit=10000',{},true);
      if(sales.ok) orders=await sales.json();
      else orders=null;
    } catch (_) { orders=null; }
    const withSales=orders===null
      ? products.map(product=>({...product,sales_count:null}))
      : aggregateProductSales(products,orders);
    return json(res,200,{products:withSales});
  }catch(e){ return json(res,503,{error:e.message||'Product database unavailable'}); }
};

module.exports.aggregateProductSales = aggregateProductSales;
