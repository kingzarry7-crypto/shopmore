const {json,requireAdmin,supa}=require('../_supabase');
const {summarizeAdminData,buildProductSalesReport}=require('../../lib/admin-analytics');

async function readList(path, label, options = {}) {
 const r=await supa(path,options,true);
 const raw=await r.text();
 if(!r.ok) {
  const error=new Error(label+' query failed ('+r.status+'): '+raw.slice(0,300));
  error.status=r.status;
  error.body=raw;
  throw error;
 }
 let rows=[];try{rows=raw?JSON.parse(raw):[];}catch(e){throw new Error(label+' response was not valid JSON: '+raw.slice(0,300));}
 if(!Array.isArray(rows))throw new Error(label+' response was not a list');
 return rows;
}

function isMissingRefundTable(error) {
 if(error.status!==404) return false;
 try {
  const payload=JSON.parse(error.body||'{}');
  return payload.code==='PGRST205' || payload.code==='42P01';
 } catch(e) {
  return false;
 }
}

module.exports=async function(req,res){
 const admin=await requireAdmin(req,res);if(!admin)return;if(req.method!=='GET')return json(res,405,{error:'Method not allowed'});
 try{
  const specs=[
   ['users','/rest/v1/profiles?select=id,email,phone,full_name,role,marketing_opt_in,created_at&order=created_at.desc&limit=1000'],
   ['messages','/rest/v1/messages?select=*&order=created_at.desc&limit=200']
  ];
  const out={};
  const orders=[];
  for(let offset=0;offset<100000;offset+=1000){
   const page=await readList('/rest/v1/orders?select=*,order_items(*)&order=created_at.desc','orders',{headers:{Range:offset+'-'+(offset+999)}});
   orders.push(...page);
   if(page.length<1000)break;
  }
  // Refund history is optional until the manual-refund migration is installed.
  // Keep it out of the orders embedding so a missing FK cannot break all admin data.
  for(const order of orders)order.order_refunds=[];
  const orderIds=orders.map(order=>String(order.id||'')).filter(id=>/^[0-9a-f-]{36}$/i.test(id));
  if(orderIds.length){
   try{
    const ids=orderIds.join(',');
    const refunds=await readList('/rest/v1/order_refunds?select=*&order_id=in.('+ids+')','refunds');
    const byOrder=new Map();
    for(const refund of refunds){
     const list=byOrder.get(refund.order_id)||[];
     list.push(refund);
     byOrder.set(refund.order_id,list);
    }
    for(const order of orders)order.order_refunds=byOrder.get(order.id)||[];
   }catch(error){
    if(!isMissingRefundTable(error))throw error;
   }
  }
  out.orders=orders;
  for(const [name,path] of specs)out[name]=await readList(path,name);
  // Load the complete inventory: a single 500-row page hid older published
  // products (including CJ imports) from the standard edit screen.
  out.products=[];
  for(let offset=0;offset<100000;offset+=1000){
   const page=await readList('/rest/v1/products?select=*&order=created_at.desc','products',{headers:{Range:offset+'-'+(offset+999)}});
   out.products.push(...page);
   if(page.length<1000)break;
  }
  // Load variants in bounded batches to keep PostgREST URLs manageable and
  // preserve each imported supplier variant's ID and SKU in the editor.
  for(let offset=0;offset<out.products.length;offset+=100){
   const group=out.products.slice(offset,offset+100);
   const ids=group.map(product=>'"'+String(product.id).replace(/"/g,'')+'"').join(',');
   const variants=await readList('/rest/v1/product_variants?select=*&product_id=in.('+encodeURIComponent(ids)+')&order=sort_order.asc','product variants');
   const byProduct=new Map();
   for(const variant of variants){const list=byProduct.get(variant.product_id)||[];list.push(variant);byProduct.set(variant.product_id,list)}
   for(const product of group)product.variants=byProduct.get(product.id)||[];
  }
  for(const product of out.products)if(!Array.isArray(product.variants))product.variants=[];
  out.analytics=summarizeAdminData(out.orders,out.products);
  const reportUrl=new URL(req.url,'https://shopmore.invalid');
  const reportFilters={};
  for(const key of ['from','to','category','search','sort','offset','limit']){if(reportUrl.searchParams.has(key))reportFilters[key]=reportUrl.searchParams.get(key);}
  out.productSalesReport=buildProductSalesReport(out.orders,out.products,reportFilters);
  return json(res,200,out);
 }catch(e){return json(res,500,{error:e.message||'Admin data unavailable'});}
};
