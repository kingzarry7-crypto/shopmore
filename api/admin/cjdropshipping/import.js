'use strict';
const { json, requireAdmin, supa } = require('../../_supabase');
const { getCjClient } = require('./_client');
const { verifiedInventoryForVariant } = require('../../../lib/suppliers/cjdropshipping-client');
const { normalizeSupplierProduct } = require('../../../lib/suppliers/registry');
const { quoteTotalUsd } = require('./shipping-quote');
const { parseCjVariantAttributes, stripVariantOptionLines } = require('../../../lib/suppliers/cjdropshipping-variants');
const MAX_RAW_DATA = 30000;
function availableInventory(inventoryData, variantId, countryCode) {
  return verifiedInventoryForVariant(inventoryData, variantId, countryCode);
}
function originalSupplierPrice(item) {
  if (!item || typeof item !== 'object') return 0;
  const fields = ['variantOriginalPrice', 'variantRetailPrice', 'variantCompareAtPrice', 'originalPrice', 'retailPrice', 'compareAtPrice', 'listPrice', 'marketPrice'];
  for (const field of fields) {
    const value = Number(item[field]);
    if (item[field] != null && item[field] !== '' && Number.isFinite(value) && value > 0) return value;
  }
  return 0;
}
module.exports = async function(req,res) {
  const admin=await requireAdmin(req,res); if(!admin)return;
  if(req.method!=='POST')return json(res,405,{error:'Method not allowed'});
  if(!process.env.CJ_API_KEY)return json(res,503,{error:'CJdropshipping is not connected. Configure CJ_API_KEY as a backend secret.'});
  try {
    const body=typeof req.body==='string'?JSON.parse(req.body):(req.body||{});
    const pid=String(body.product_id||'').trim(), vid=String(body.variant_id||'').trim();
    const origin=String(body.origin_country||'').trim().toUpperCase();
    const destination=String(body.destination_country||'NG').trim().toUpperCase();
    const logisticName=String(body.logistic_name||'').trim();
    const quantity=Number(body.quantity==null?1:body.quantity), exchangeRate=Number(body.exchange_rate);
    if(!pid||!vid)return json(res,400,{error:'Choose a CJ product and variant.'});
    if(!/^[A-Z]{2}$/.test(origin)||!/^[A-Z]{2}$/.test(destination))return json(res,400,{error:'Shipping origin and destination must be valid two-letter country codes.'});
    if(quantity!==1)return json(res,400,{error:'ShopMore currently imports one supplier unit per product draft. Use quantity 1 so the landed cost and suggested selling price match one unit.'});
    if(!Number.isFinite(exchangeRate)||exchangeRate<=0||exchangeRate>100000000)return json(res,400,{error:'Enter a valid USD-to-NGN exchange rate.'});
    const client=getCjClient();
    const details=await client.getProductDetails({productId:pid,countryCode:origin});
    const product=details.product;
    const variant=(Array.isArray(product.variants)?product.variants:[]).find(item=>String(item.vid)===vid);
    if(!variant)return json(res,404,{error:'The selected CJ variant is no longer available.'});
    const liveInventory=await client.getInventoryByProductId({productId:pid});
    const stock=availableInventory(liveInventory.inventory,vid,origin);
    if(stock===null||stock<quantity)return json(res,409,{error:'The selected variant no longer has enough verified real-time stock in that origin country.'});
    // Product pricing is item-cost-only. Freight is handled separately at consolidated procurement time.
    // An optional quote may be retained for planning, but it never increases the product's retail price.
    let freight=null,option=null,shippingUsd=0;
    if(logisticName){
      freight=await client.calculateFreight({startCountryCode:origin,endCountryCode:destination,variantId:vid,quantity,zip:body.destination_postcode});
      option=freight.options.find(item=>String(item.logisticName||'').trim()===logisticName);
      if(!option)return json(res,409,{error:'The selected shipping method is no longer available. Request a fresh shipping quote.'});
      const quoted=quoteTotalUsd(option);
      if(quoted===null)return json(res,502,{error:'CJ did not return a usable price for the selected shipping method.'});
      shippingUsd=quoted;
    }
    if(shippingUsd===null)return json(res,502,{error:'CJ did not return a usable price for the selected shipping method.'});
    const sourceCost=Number(variant.variantSellPrice||product.sellPrice);
    if(!Number.isFinite(sourceCost)||sourceCost<=0)return json(res,502,{error:'CJ did not return a usable variant price.'});
    const productTitle=String(product.productNameEn||product.productSku||'CJ product').trim();
    const variantTitle=String(variant.variantNameEn||variant.variantKey||variant.variantSku||'').trim();
    const title=productTitle.slice(0,150);
    const record={
      id:String(pid+':'+vid).slice(0,180),title,
      description:stripVariantOptionLines(String(product.description||title),Array.isArray(product.variants)&&product.variants.length>0&&product.variants.every(item=>{const attrs=parseCjVariantAttributes(item,product.description);return Boolean(attrs.Color&&attrs.Size)})).slice(0,1500),
      category:String(product.categoryName||'General').slice(0,60),
      brand:String(product.brandName||product.brand||'').trim().slice(0,80),
      image_url:variant.variantImage||product.bigImage||'',
      source_cost:sourceCost,source_original_price:originalSupplierPrice(variant)||originalSupplierPrice(product)||0,shipping_cost:0,quoted_shipping_cost:shippingUsd,stock,currency:'USD',
      product_id:String(pid+':'+vid).slice(0,180),cj_product_id:pid,variant_id:vid,product_sku:String(product.productSku||''),variant_sku:String(variant.variantSku||''),
      origin_country:origin,destination_country:destination,destination_postcode:String(body.destination_postcode||'').trim().slice(0,32),
      inventory_request_id:liveInventory.request_id,
      shipping_quote:{origin_country:origin,destination_country:destination,destination_postcode:String(body.destination_postcode||'').trim().slice(0,32),quantity,method:logisticName,
        freight_usd:shippingUsd,delivery_estimate:option?String(option.logisticAging||option.arrivalTime||''):'',request_id:freight?freight.request_id||null:null},
      procurement_shipping_policy:'consolidated_batch',
      variants:(Array.isArray(product.variants)?product.variants:[]).slice(0,100).map((item,index)=>{
        const label=String(item.variantNameEn||item.variantKey||item.variantSku||('Option '+(index+1))).trim();
        const attributes=parseCjVariantAttributes(item,product.description);
        if(!Object.keys(attributes).length)attributes.Option=label;
        const available=verifiedInventoryForVariant(liveInventory.inventory,item.vid,origin);
        const cost=Number(item.variantSellPrice||product.sellPrice);
        return {id:String(item.vid||''),sku:String(item.variantSku||item.vid||''),title:label,attributes,
          source_cost:Number.isFinite(cost)&&cost>0?cost:null,original_source_cost:originalSupplierPrice(item)||originalSupplierPrice(product)||0,currency:'USD',stock:available===null?0:available,
          image_url:item.variantImage||product.bigImage||''};
      }).filter(item=>item.id&&Number.isFinite(item.source_cost)&&item.source_cost>0)
    };
    const normalized=normalizeSupplierProduct('cjdropshipping',record,{exchangeRate,currency:'USD'});
    const rawJson=JSON.stringify(record);
    if(rawJson.length>MAX_RAW_DATA)return json(res,400,{error:'CJ product details are too large to store in an import draft.'});
    normalized.raw_data=record;
    const saved=await supa('/rest/v1/product_import_drafts?on_conflict=supplier,supplier_product_id',{
      method:'POST',headers:{Prefer:'resolution=ignore-duplicates,return=representation'},body:JSON.stringify([normalized])
    },true);
    if(!saved.ok)throw new Error('Could not save the CJ product to the review queue: '+(await saved.text()).slice(0,220));
    const inserted=await saved.json();
    const calculation = inserted.length ? {
      exchange_rate: exchangeRate,
      supplier_cost_usd: sourceCost,
      shipping_cost_usd: shippingUsd,
      supplier_cost_ngn: Math.round(sourceCost * exchangeRate * 100) / 100,
      shipping_cost_ngn: Math.round(shippingUsd * exchangeRate * 100) / 100,
      landed_cost_ngn: normalized.landed_cost,
      markup_percent: normalized.markup_percent,
      suggested_price_ngn: normalized.suggested_price
    } : null;
    return json(res,201,{supplier:'cjdropshipping',imported:inserted.length,skipped_duplicates:inserted.length?0:1,
      status:inserted.length?'pending_review':'duplicate',suggested_price_ngn:inserted.length?normalized.suggested_price:null,
      shipping_cost_usd:shippingUsd,calculation,published:false,order_created:false});
  } catch(error) { return json(res,502,{error:error.message||'Could not import the CJ product.'}); }
};
module.exports.availableInventory=availableInventory;
module.exports.originalSupplierPrice=originalSupplierPrice;
