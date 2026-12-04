'use strict';
const {json,requireAdmin,supa}=require('../../_supabase');
const {getAliExpressDropshipClient}=require('./_client');
const {normalizeSupplierProduct}=require('../../../lib/suppliers/registry');
const MAX_RAW_DATA=30000;
function safeIntegerStock(value){const stock=Number(value);return Number.isInteger(stock)&&stock>=0&&stock<=1000000?stock:null}
module.exports=async function(req,res){
 const admin=await requireAdmin(req,res);if(!admin)return;
 if(req.method!=='POST')return json(res,405,{error:'Method not allowed'});
 try{
  const body=typeof req.body==='string'?JSON.parse(req.body):(req.body||{});
  const productId=String(body.product_id||'').trim(),variantId=String(body.variant_id||'').trim(),serviceName=String(body.service_name||'').trim();
  const origin=String(body.origin_country||'CN').trim().toUpperCase(),destination=String(body.destination_country||'NG').trim().toUpperCase(),exchangeRate=Number(body.exchange_rate);
  if(!productId||!variantId||!serviceName)return json(res,400,{error:'Choose an AliExpress product, SKU and shipping method.'});
  if(!/^[A-Z]{2}$/.test(origin)||!/^[A-Z]{2}$/.test(destination))return json(res,400,{error:'Shipping origin and destination must be two-letter country codes.'});
  if(!Number.isFinite(exchangeRate)||exchangeRate<=0||exchangeRate>100000000)return json(res,400,{error:'Enter a valid currency-to-NGN exchange rate.'});
  const client=getAliExpressDropshipClient(),details=await client.getProductDetails({productId,shipToCountry:destination,targetCurrency:'USD'});
  const product=details.product,variant=details.variants.find(item=>item.id===variantId);
  if(!variant)return json(res,404,{error:'The selected AliExpress SKU variant is no longer available.'});
  const minimumOrder=variant.minimum_order_quantity;
  if(!Number.isInteger(minimumOrder)||minimumOrder!==1)return json(res,409,{error:minimumOrder&&minimumOrder>1?'This AliExpress SKU requires a minimum order of '+minimumOrder+' units. The current ShopMore unit importer only supports one-unit SKUs.':'AliExpress did not provide a verified minimum order quantity for this SKU. Reload the product or choose another SKU.'});
  const stock=safeIntegerStock(variant.available_stock);
  if(!variant.stock_verified||stock===null||stock<1)return json(res,409,{error:'AliExpress does not report verified available stock for this SKU.'});
  if(String(product.status||'').toLowerCase()!=='onselling')return json(res,409,{error:'AliExpress has not confirmed that this product is currently on sale.'});
  const sourceCost=Number(variant.source_cost);
  if(!Number.isFinite(sourceCost)||sourceCost<=0||variant.currency!=='USD')return json(res,409,{error:'The selected SKU has no usable USD supplier price. Reload the product before importing.'});
  const options=await client.calculateFreight({productId,quantity:1,originCountry:origin,destinationCountry:destination,price:sourceCost,priceCurrency:variant.currency});
  const freight=options.find(o=>o.service_name===serviceName&&o.currency==='USD');
  if(!freight)return json(res,409,{error:'The selected shipping option or USD price is no longer available. Request a fresh quote.'});
  const skuId=variant.id,title=String(product.title||'').slice(0,150);
  const sourceUrl=product.product_url||'https://www.aliexpress.com/item/'+productId+'.html';
  const record={id:String(productId+':'+skuId).slice(0,180),product_id:String(productId+':'+skuId).slice(0,180),aliexpress_product_id:productId,brand:String(product.brand||product.brandName||'').trim().slice(0,80),
   sku_id:skuId,sku_code:variant.sku,title,description:product.description||title,category:product.category||'General',image_url:product.image_url||'',
   product_url:sourceUrl,source_cost:sourceCost,shipping_cost:0,currency:'USD',stock,
   variants:details.variants.slice(0,100).filter(item=>item&&item.id&&item.stock_verified&&Number(item.minimum_order_quantity)===1&&Number.isFinite(Number(item.source_cost))&&Number(item.source_cost)>0).map(item=>({
    id:String(item.id),sku:String(item.sku||item.id),title:String(item.title||item.sku||item.id),
    attributes:item.attributes&&typeof item.attributes==='object'?item.attributes:{Option:String(item.title||item.sku||item.id)},
    source_cost:Number(item.source_cost),currency:String(item.currency||'USD'),
    stock:Number.isInteger(Number(item.available_stock))?Number(item.available_stock):0
   })),
   freight_quote:{service_name:freight.service_name,cost:freight.cost,currency:freight.currency,delivery_estimate:freight.delivery_estimate,
    origin_country:origin,destination_country:destination,quantity:1}};
  const normalized=normalizeSupplierProduct('aliexpress',{product_id:record.product_id,title:record.title,description:record.description,category:record.category,
   image_url:record.image_url,source_url:record.product_url,brand:record.brand,source_cost:record.source_cost,shipping_cost:record.shipping_cost,stock:record.stock,currency:'USD'},
   {exchangeRate,currency:'USD'});
  const rawJson=JSON.stringify(record);if(rawJson.length>MAX_RAW_DATA)return json(res,400,{error:'AliExpress product data is too large to store in an import draft.'});
  normalized.raw_data=record;
  const saved=await supa('/rest/v1/product_import_drafts?on_conflict=supplier,supplier_product_id',{
   method:'POST',headers:{Prefer:'resolution=ignore-duplicates,return=representation'},body:JSON.stringify([normalized])
  },true);
  if(!saved.ok)throw new Error('Could not save the AliExpress product to the review queue: '+(await saved.text()).slice(0,220));
  const inserted=await saved.json();
  return json(res,201,{supplier:'aliexpress',imported:inserted.length,skipped_duplicates:inserted.length?0:1,status:inserted.length?'pending_review':'duplicate',
   suggested_price_ngn:inserted.length?normalized.suggested_price:null,shipping_cost_usd:freight.cost,published:false,order_created:false});
 }catch(error){return json(res,502,{error:error.message||'Could not import the AliExpress product.'})}
};
module.exports.safeIntegerStock=safeIntegerStock;
