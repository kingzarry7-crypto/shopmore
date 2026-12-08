'use strict';
const { resolveDeliveryFee } = require('../api/_store-settings');
function normalizeShippingOrigin(value){const origin=String(value||'').trim().toLowerCase();if(['nigeria','local','ng'].includes(origin))return 'nigeria';if(['overseas','international','abroad'].includes(origin))return 'overseas';return ''}
function deliveryDaysFor(product,origin){const days=Number(product&&product.delivery_days);if(Number.isInteger(days)&&days>=1&&days<=90)return days;return origin==='nigeria'?3:origin==='overseas'?10:null}
function validProductFee(product){if(!product||product.delivery_fee==null||product.delivery_fee==='')return null;const fee=Number(product.delivery_fee);if(!Number.isSafeInteger(fee)||fee<0||fee>100000000)throw new Error('A product has an invalid delivery fee. Please contact ShopMore support.');return fee}
// Same-origin products share one shipment fee (the highest product override).
// Unclassified legacy products remain usable with a generic fee and no guessed ETA.
function resolveOrderDelivery(items,products,city,state,settings){
 const map=products instanceof Map?products:new Map((Array.isArray(products)?products:[]).map(p=>[String(p.id),p])),groups=new Map();
 for(const item of Array.isArray(items)?items:[]){
  const p=map.get(String(item.product_id||item.id||''));if(!p)throw new Error('A product in your cart is no longer available.');
  const origin=normalizeShippingOrigin(p.shipping_origin)||'unclassified',days=deliveryDaysFor(p,origin),override=validProductFee(p);
  const fallback=origin==='nigeria'?resolveDeliveryFee(city,state,settings):Number(settings&&settings.shipping_fee!=null?settings.shipping_fee:2000);
  const group=groups.get(origin)||{shipping_origin:origin,delivery_days:days,delivery_fee:0,product_ids:[]};
  group.delivery_days=Math.max(Number(group.delivery_days||0),Number(days||0))||null;group.delivery_fee=Math.max(Number(group.delivery_fee||0),override==null?fallback:override);group.product_ids.push(String(p.id));groups.set(origin,group);
 }
 const threshold=Number(settings&&settings.free_shipping_from||0),subtotal=(Array.isArray(items)?items:[]).reduce((sum,item)=>{const p=map.get(String(item.product_id||item.id||''));return sum+Number(item.quantity||item.qty||0)*Number(item.unit_price||p&&p.price||0)},0);
 const snapshots=Array.from(groups.values()).map(g=>{const free=g.shipping_origin==='nigeria'&&threshold>0&&subtotal>=threshold;const eta=g.shipping_origin==='unclassified'?'Delivery timing to be confirmed':g.shipping_origin==='nigeria'?(g.delivery_days===3?'Within 72 hours':'Approximately '+g.delivery_days+' days'):(g.delivery_days===10?'Approximately 10 days':'Approximately '+g.delivery_days+' days');return Object.assign({},g,{delivery_fee:free?0:g.delivery_fee,estimated_delivery:eta})});
 const origins=snapshots.map(g=>g.shipping_origin),knownOrigins=origins.filter(x=>x!=='unclassified');
 return {delivery_fee:snapshots.reduce((sum,g)=>sum+Number(g.delivery_fee||0),0),delivery_method:knownOrigins.includes('nigeria')&&knownOrigins.includes('overseas')?'multiple_shipments':'standard',estimated_delivery:snapshots.map(g=>g.estimated_delivery+(g.shipping_origin==='overseas'?' (international shipment)':g.shipping_origin==='nigeria'?' (Nigeria delivery)':'')).join(' · ')||'Delivery estimate to be confirmed',delivery_details:{destination:{city:String(city||'').trim(),state:String(state||'').trim()},groups:snapshots,calculated_at:new Date().toISOString(),currency:'NGN'}};
}
module.exports={normalizeShippingOrigin,deliveryDaysFor,resolveOrderDelivery};
