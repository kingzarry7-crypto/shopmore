'use strict';
const {json,requireAdmin}=require('../../_supabase');
const {getAliExpressDropshipClient}=require('./_client');
module.exports=async function(req,res){
 const admin=await requireAdmin(req,res);if(!admin)return;
 if(req.method!=='POST')return json(res,405,{error:'Method not allowed'});
 try{
  const body=typeof req.body==='string'?JSON.parse(req.body):(req.body||{});
  const productId=String(body.product_id||'').trim(),variantId=String(body.variant_id||'').trim();
  const quantity=Number(body.quantity==null?1:body.quantity),exchangeRate=Number(body.exchange_rate),price=Number(body.price),currency=String(body.currency||'USD').trim().toUpperCase();
  if(!productId||!variantId)return json(res,400,{error:'Choose a product and SKU variant before requesting shipping.'});
  if(!Number.isFinite(exchangeRate)||exchangeRate<=0||exchangeRate>100000000)return json(res,400,{error:'Enter a valid currency-to-NGN exchange rate.'});
  const client=getAliExpressDropshipClient(),product=await client.getProductDetails({productId,shipToCountry:body.destination_country||'NG',targetCurrency:'USD'});
  if(String(product.product.status||'').toLowerCase()!=='onselling')return json(res,409,{error:'AliExpress has not confirmed that this product is currently on sale.'});
  const variant=product.variants.find(item=>item.id===variantId);
  if(!variant)return json(res,404,{error:'The selected AliExpress SKU variant is no longer available.'});
  const minimumOrder=variant.minimum_order_quantity;
  if(!Number.isInteger(minimumOrder)||minimumOrder!==1)return json(res,409,{error:minimumOrder&&minimumOrder>1?'This AliExpress SKU requires a minimum order of '+minimumOrder+' units. The current ShopMore unit importer only supports one-unit SKUs.':'AliExpress did not provide a verified minimum order quantity for this SKU. Reload the product or choose another SKU.'});
  if(quantity!==1)return json(res,400,{error:'The ShopMore AliExpress importer currently supports one unit per draft.'});
  if(!variant.stock_verified||variant.available_stock<quantity)return json(res,409,{error:'AliExpress does not report enough available stock for this SKU.'});
  if(!Number.isFinite(price)||price<=0||price!==variant.source_cost||currency!==variant.currency)return json(res,409,{error:'The selected SKU price changed. Reload the product and request a fresh quote.'});
  const options=await client.calculateFreight({productId,quantity,originCountry:body.origin_country||'CN',destinationCountry:body.destination_country||'NG',
   price:variant.source_cost,priceCurrency:variant.currency,cityCode:body.city_code,provinceCode:body.province_code});
  const quotes=options.map(o=>({service_name:o.service_name,cost:o.cost,currency:o.currency,
   cost_ngn:o.currency==='USD'?Math.ceil(o.cost*exchangeRate*100)/100:null,delivery_estimate:o.delivery_estimate}));
  return json(res,200,{supplier:'aliexpress',product_id:productId,variant_id:variantId,origin_country:String(body.origin_country||'CN').toUpperCase(),
   destination_country:String(body.destination_country||'NG').toUpperCase(),quantity,currency:variant.currency,exchange_rate:exchangeRate,quotes,quote_only:true,no_order_created:true});
 }catch(error){return json(res,502,{error:error.message||'AliExpress shipping quote failed.'})}
};
