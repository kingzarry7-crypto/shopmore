'use strict';
const { API_URL, timestampGMT8, signAliExpressParams } = require('./aliexpress-client');
const PRODUCT_METHOD='aliexpress.ds.product.get';
const FREIGHT_METHOD='aliexpress.logistics.buyer.freight.calculate';
function asArray(value,nestedKey){if(Array.isArray(value))return value;if(!value||typeof value!=='object')return [];if(nestedKey&&value[nestedKey]!==undefined)return asArray(value[nestedKey]);return Object.values(value).find(Array.isArray)||[]}
function stripMarkup(value,max=1500){return String(value||'').replace(/<script\b[\s\S]*?<\/script>/gi,' ').replace(/<style\b[\s\S]*?<\/style>/gi,' ').replace(/<[^>]*>/g,' ').replace(/&nbsp;/gi,' ').replace(/&amp;/gi,'&').replace(/&quot;/gi,'"').replace(/&#39;/gi,"'").replace(/\s+/g,' ').trim().slice(0,max)}
function safeHttps(value){try{const u=new URL(String(value||'').trim());return u.protocol==='https:'&&!u.username&&!u.password?u.toString():''}catch{return ''}}
function minimumOrderQuantity(sku){
 const raw=sku&&sku.sku_bulk_order;
 if(raw===undefined||raw===null||String(raw).trim()==='')return null;
 const value=Number(raw);
 return Number.isInteger(value)&&value>0&&value<=1000000?value:null;
}
function safeAliExpressImageUrl(value){
 try{
  const url=new URL(String(value||'').trim());
  if(url.username||url.password)return '';
  const host=url.hostname.toLowerCase();
  const trustedCdn=host==='alicdn.com'||host.endsWith('.alicdn.com')||
   host==='aliexpress-media.com'||host.endsWith('.aliexpress-media.com');
  if(url.protocol==='https:')return url.toString();
  if(url.protocol==='http:'&&trustedCdn){url.protocol='https:';return url.toString()}
  return '';
 }catch{return ''}
}

function unwrapDropshipProduct(payload){
 const wrapper=payload&&payload.aliexpress_ds_product_get_response;
 if(!wrapper){const e=payload&&payload.error_response;throw new Error(String(e&&(e.sub_msg||e.msg)||'AliExpress returned an invalid dropshipper product response.').slice(0,180))}
 const code=wrapper.rsp_code;
 if(code!==undefined&&code!==null&&String(code)!=='200')throw new Error(String(wrapper.rsp_msg||'AliExpress dropshipper product lookup failed ('+code+').').slice(0,180));
 const result=wrapper.result||{},base=result.ae_item_base_info_dto||result.aeItemBaseInfoDto;
 if(!base||typeof base!=='object')throw new Error(String(wrapper.rsp_msg||'AliExpress did not return product details for this item.').slice(0,180));
 const sc=result.ae_item_sku_info_dtos||result.aeItemSkuInfoDtos||{},rawSkus=asArray(sc,'ae_item_sku_info_d_t_o');
 const multimedia=result.ae_multimedia_info_dto||result.aeMultimediaInfoDto||{};
 const images=String(multimedia.image_urls||multimedia.imageUrls||'').split(/[;,]/).map(safeAliExpressImageUrl).filter(Boolean).slice(0,12);
 const productId=String(base.product_id||base.productId||''),title=stripMarkup(base.subject||base.title||'',180);
 if(!productId||!title)throw new Error('AliExpress product details did not include a valid product ID and title.');
 const variants=rawSkus.map(sku=>{
  const id=String(sku.id||sku.sku_id||sku.skuId||''),price=Number(sku.offer_sale_price||sku.sku_price||sku.offer_bulk_sale_price),minOrder=minimumOrderQuantity(sku);
  const currency=String(sku.currency_code||base.currency_code||'USD').trim().toUpperCase(),rawStock=Number(sku.sku_available_stock);
  const stock=Number.isInteger(rawStock)&&rawStock>=0?rawStock:0;
  const properties=asArray(sku.ae_sku_property_dtos,'ae_sku_property_d_t_o');
  const attributes={};
  properties.forEach(property=>{
   const name=stripMarkup(property.sku_property_name||property.skuPropertyName||'',50);
   const value=stripMarkup(property.sku_property_value||property.skuPropertyValue||'',100);
   if(name&&value)attributes[name]=value;
  });
  const props=Object.entries(attributes).map(([name,value])=>name+': '+value);
  return {id,title:props.join(' / ')||sku.sku_code||id,sku:String(sku.sku_code||''),attributes,
    source_cost:Number.isFinite(price)&&price>0?price:null,minimum_order_quantity:minOrder,
    currency:/^[A-Z]{3}$/.test(currency)?currency:'USD',available_stock:sku.sku_stock===false?0:stock,
    stock_verified:Number.isInteger(rawStock)&&rawStock>=0&&sku.sku_stock!==false};
 }).filter(v=>v.id);
 const status=String(base.product_status_type||'').trim();
 return {product:{id:productId,title,description:stripMarkup(base.detail||base.mobile_detail||title),category:String(base.category_id||''),
  currency:String(base.currency_code||'USD').toUpperCase(),status,image_url:images[0]||'',images,
  product_url:/^\d+$/.test(productId)?'https://www.aliexpress.com/item/'+productId+'.html':''},variants};
}
function unwrapFreight(payload){
 const wrapper=payload&&payload.aliexpress_logistics_buyer_freight_calculate_response;
 if(!wrapper){const e=payload&&payload.error_response;throw new Error(String(e&&(e.sub_msg||e.msg)||'AliExpress returned an invalid freight response.').slice(0,180))}
 const result=wrapper.result||{};
 if(result.success===false||(String(result.error_code||'')!==''&&String(result.error_code)!=='0'))throw new Error(String(result.error_desc||'AliExpress could not calculate shipping for this product and route.').slice(0,180));
 const list=result.aeop_freight_calculate_result_for_buyer_d_t_o_list||result.aeopFreightCalculateResultForBuyerDTOList||{};
 const options=asArray(list,'aeop_freight_calculate_result_for_buyer_dto').map(o=>{
  const f=o.freight||{},cost=Number(f.amount),currency=String(f.currency_code||f.currencyCode||'').trim().toUpperCase();
  if(o.success===false||String(o.error_code||'0')!=='0'||!Number.isFinite(cost)||cost<0||!/^[A-Z]{3}$/.test(currency))return null;
  return {service_name:String(o.service_name||o.serviceName||'AliExpress shipping').trim(),cost,currency,
   delivery_estimate:String(o.estimated_delivery_time||o.estimatedDeliveryTime||''),error_code:String(o.error_code||'0')};
 }).filter(Boolean);
 if(result.success===false)throw new Error(String(result.error_desc||'AliExpress freight calculation failed.').slice(0,180));
 return options;
}
function createAliExpressDropshipClient({appKey,appSecret,sessionKey,fetchImpl=globalThis.fetch,now=()=>new Date()}={}){
 const key=String(appKey||'').trim(),secret=String(appSecret||''),session=String(sessionKey||'').trim();
 if(!key||!secret)throw new Error('AliExpress app credentials are not configured.');
 if(!session)throw new Error('AliExpress dropshipper authorization is required. Configure ALIEXPRESS_SESSION_KEY as a private backend secret.');
 if(typeof fetchImpl!=='function')throw new Error('A fetch implementation is required.');
 async function call(method,apiParams){
  const params={app_key:key,format:'json',method,session,sign_method:'hmac',timestamp:timestampGMT8(now()),v:'2.0',...apiParams};
  params.sign=signAliExpressParams(params,secret);
  let response;
  try{response=await fetchImpl(API_URL,{method:'POST',headers:{Accept:'application/json','Content-Type':'application/x-www-form-urlencoded;charset=utf-8'},
   body:new URLSearchParams(params).toString(),signal:typeof AbortSignal!=='undefined'&&typeof AbortSignal.timeout==='function'?AbortSignal.timeout(15000):undefined})}
  catch{throw new Error('Could not reach the AliExpress dropshipper API. Check the backend network and try again.')}
  let payload;try{payload=await response.json()}catch{throw new Error('AliExpress returned an unreadable dropshipper API response.')}
  if(!response.ok)throw new Error('AliExpress API request failed (HTTP '+response.status+').');
  if(payload&&payload.error_response){const e=payload.error_response;throw new Error(String(e.sub_msg||e.msg||'AliExpress API request failed.').replace(/[\r\n]+/g,' ').slice(0,180))}
  return payload;
 }
 async function getProductDetails({productId,shipToCountry='NG',targetCurrency='USD',targetLanguage='EN'}={}){
  const id=String(productId||'').trim(),country=String(shipToCountry||'NG').trim().toUpperCase(),currency=String(targetCurrency||'USD').toUpperCase();
  if(!/^\d{5,24}$/.test(id))throw new Error('Enter a valid AliExpress numeric product ID.');
  if(!/^[A-Z]{2}$/.test(country))throw new Error('Shipping destination must be a two-letter country code.');
  if(!/^[A-Z]{3}$/.test(currency))throw new Error('Target currency must be a three-letter ISO code.');
  return unwrapDropshipProduct(await call(PRODUCT_METHOD,{product_id:id,ship_to_country:country,target_currency:currency,target_language:targetLanguage}));
 }
 async function calculateFreight({productId,quantity=1,originCountry='CN',destinationCountry='NG',price,priceCurrency='USD',cityCode,provinceCode}={}){
  const id=String(productId||'').trim(),origin=String(originCountry||'').trim().toUpperCase(),destination=String(destinationCountry||'').trim().toUpperCase();
  const count=Number(quantity),amount=Number(price),currency=String(priceCurrency||'').trim().toUpperCase();
  if(!/^\d{5,24}$/.test(id))throw new Error('Enter a valid AliExpress numeric product ID.');
  if(!/^[A-Z]{2}$/.test(origin)||!/^[A-Z]{2}$/.test(destination))throw new Error('Shipping origin and destination must be two-letter country codes.');
  if(!Number.isInteger(count)||count<1||count>99)throw new Error('Shipping quantity must be from 1 to 99.');
  if(!Number.isFinite(amount)||amount<=0||amount>1000000000)throw new Error('A valid product price is required for freight calculation.');
  if(!/^[A-Z]{3}$/.test(currency))throw new Error('Product price currency must be a three-letter ISO code.');
  const dto={country_code:destination,product_id:Number(id),product_num:count,send_goods_country_code:origin,price:String(amount),price_currency:currency,
   ...(cityCode?{city_code:String(cityCode).slice(0,32)}:{}),...(provinceCode?{province_code:String(provinceCode).slice(0,32)}:{})};
  return unwrapFreight(await call(FREIGHT_METHOD,{param_aeop_freight_calculate_for_buyer_d_t_o:JSON.stringify(dto)}));
 }
 return {getProductDetails,calculateFreight};
}
module.exports={PRODUCT_METHOD,FREIGHT_METHOD,minimumOrderQuantity,safeAliExpressImageUrl,unwrapDropshipProduct,unwrapFreight,createAliExpressDropshipClient};
