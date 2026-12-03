'use strict';
const {json,requireAdmin}=require('../../_supabase');
const {getAliExpressDropshipClient}=require('./_client');
module.exports=async function(req,res){
 const admin=await requireAdmin(req,res);if(!admin)return;
 if(req.method!=='POST')return json(res,405,{error:'Method not allowed'});
 try{
  const body=typeof req.body==='string'?JSON.parse(req.body):(req.body||{});
  const result=await getAliExpressDropshipClient().getProductDetails({productId:body.product_id,shipToCountry:body.destination_country||'NG',targetCurrency:'USD'});
  if(String(result.product.status||'').toLowerCase()!=='onselling')return json(res,409,{error:'AliExpress has not confirmed that this product is currently on sale.'});
  return json(res,200,{supplier:'aliexpress',product:result.product,variants:result.variants.map(v=>({
   id:v.id,title:v.title,sku:v.sku,price:v.source_cost,currency:v.currency,stock:v.available_stock,stock_verified:v.stock_verified,minimum_order_quantity:v.minimum_order_quantity
  })),dropshipper_api:true,import_enabled:true});
 }catch(error){return json(res,502,{error:error.message||'Could not load AliExpress dropshipper product details.'})}
};
