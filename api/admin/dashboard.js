const {json,requireAdmin,supa}=require('../_supabase');
const {summarizeAdminData,buildProductSalesReport}=require('../../lib/admin-analytics');
module.exports=async function(req,res){
 const admin=await requireAdmin(req,res);if(!admin)return;if(req.method!=='GET')return json(res,405,{error:'Method not allowed'});
 try{
  const specs=[
   ['products','/rest/v1/products?select=*&order=created_at.desc&limit=500'],
   ['users','/rest/v1/profiles?select=id,email,phone,full_name,role,marketing_opt_in,created_at&order=created_at.desc&limit=1000'],
   ['messages','/rest/v1/messages?select=*&order=created_at.desc&limit=200']
  ];
  const out={};
  const orders=[];
  for(let offset=0;offset<100000;offset+=1000){
   const r=await supa('/rest/v1/orders?select=*,order_items(*),order_refunds(*)&order=created_at.desc',{headers:{Range:offset+'-'+(offset+999)}},true);
   const raw=await r.text();
   if(!r.ok) throw new Error('orders query failed ('+r.status+'): '+raw.slice(0,300));
   let page=[];try{page=raw?JSON.parse(raw):[];}catch(e){throw new Error('orders response was not valid JSON: '+raw.slice(0,300));}
   if(!Array.isArray(page))throw new Error('orders response was not a list');
   orders.push(...page);
   if(page.length<1000)break;
  }
  out.orders=orders;
  for(const [name,path] of specs){
   const r=await supa(path,{},true);
   const raw=await r.text();
   if(!r.ok) throw new Error(name+' query failed ('+r.status+'): '+raw.slice(0,300));
   try{out[name]=raw?JSON.parse(raw):[];}catch(e){throw new Error(name+' response was not valid JSON: '+raw.slice(0,300));}
  }
  out.analytics=summarizeAdminData(out.orders,out.products);
  const reportUrl=new URL(req.url,'https://shopmore.invalid');
  const reportFilters={};
  for(const key of ['from','to','category','search','sort','offset','limit']){if(reportUrl.searchParams.has(key))reportFilters[key]=reportUrl.searchParams.get(key);}
  out.productSalesReport=buildProductSalesReport(out.orders,out.products,reportFilters);
  return json(res,200,out);
 }catch(e){return json(res,500,{error:e.message||'Admin data unavailable'});}
};
