const { json, requireAdmin, supa } = require('../_supabase');
const { notifyAllCustomers } = require('../_promotion-notifications');
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
function parse(body, partial) {
  const src=body||{}, out={};
  const has=k=>!partial||Object.prototype.hasOwnProperty.call(src,k);
  if(has('name')){out.name=String(src.name||'').trim();if(out.name.length<3||out.name.length>120)throw new Error('Promotion name must be 3–120 characters');}
  if(has('description')){out.description=String(src.description||'').slice(0,500);}
  if(has('discountType')){out.discount_type=String(src.discountType||'');if(!['percentage','fixed'].includes(out.discount_type))throw new Error('Choose percentage or fixed discount');}
  if(has('discountValue')){out.discount_value=Number(src.discountValue);if(!Number.isFinite(out.discount_value)||out.discount_value<=0)throw new Error('Discount value must be greater than zero');}
  if(has('scope')){out.scope=String(src.scope||'');if(!['all','category','products'].includes(out.scope))throw new Error('Choose all products, categories or selected products');}
  if(has('categories')){out.categories=Array.isArray(src.categories)?[...new Set(src.categories.map(x=>String(x).trim()).filter(Boolean))].slice(0,50):[];}
  if(has('productIds')){out.product_ids=Array.isArray(src.productIds)?[...new Set(src.productIds.map(x=>String(x).trim()).filter(Boolean))].slice(0,100):[];}
  if(has('minimumSubtotal')){out.minimum_subtotal=Number(src.minimumSubtotal??0);if(!Number.isFinite(out.minimum_subtotal)||out.minimum_subtotal<0)throw new Error('Minimum spend is invalid');}
  if(has('maximumDiscount')){out.maximum_discount=src.maximumDiscount===''||src.maximumDiscount==null?null:Number(src.maximumDiscount);if(out.maximum_discount!==null&&(!Number.isFinite(out.maximum_discount)||out.maximum_discount<=0))throw new Error('Maximum discount must be greater than zero');}
  if(has('maxRedemptions')){out.max_redemptions=src.maxRedemptions===''||src.maxRedemptions==null?null:Number(src.maxRedemptions);if(out.max_redemptions!==null&&(!Number.isSafeInteger(out.max_redemptions)||out.max_redemptions<1))throw new Error('Maximum uses must be a positive whole number');}
  if(has('perUserLimit')){out.per_user_limit=Number(src.perUserLimit??1);if(!Number.isSafeInteger(out.per_user_limit)||out.per_user_limit<1||out.per_user_limit>100)throw new Error('Customer limit must be between 1 and 100');}
  if(has('priority')){out.priority=Number(src.priority??0);if(!Number.isSafeInteger(out.priority)||out.priority<0||out.priority>1000)throw new Error('Priority must be between 0 and 1000');}
  if(has('startsAt')){const d=src.startsAt?new Date(src.startsAt):null;if(d&&!Number.isFinite(d.getTime()))throw new Error('Start date is invalid');out.starts_at=d?d.toISOString():null;}
  if(has('endsAt')){const d=src.endsAt?new Date(src.endsAt):null;if(d&&!Number.isFinite(d.getTime()))throw new Error('End date is invalid');out.ends_at=d?d.toISOString():null;}
  if(has('active')){if(src.active!==undefined&&typeof src.active!=='boolean')throw new Error('Active must be true or false');out.active=src.active!==false;}
  const type=out.discount_type||src.discountType, value=out.discount_value??Number(src.discountValue);
  if(type==='percentage'&&value>100)throw new Error('Percentage discount cannot exceed 100');
  const scope=out.scope||src.scope, categories=out.categories||src.categories||[], ids=out.product_ids||src.productIds||[];
  if(scope==='category'&&!categories.length)throw new Error('Choose at least one category');
  if(scope==='products'&&!ids.length)throw new Error('Choose at least one product');
  const start=Object.prototype.hasOwnProperty.call(out,'starts_at')?out.starts_at:src.startsAt;
  const end=Object.prototype.hasOwnProperty.call(out,'ends_at')?out.ends_at:src.endsAt;
  if(start&&end&&Date.parse(start)>=Date.parse(end))throw new Error('End date must be later than start date');
  return out;
}
module.exports=async function(req,res){
 const admin=await requireAdmin(req,res);if(!admin)return;
 try{
  if(req.method==='GET'){
   const r=await supa('/rest/v1/promotions?select=*&order=created_at.desc&limit=200',{},true);
   if(!r.ok)throw new Error('Could not load promotions');
   const rows=await r.json();const ids=rows.map(x=>x.id).filter(x=>UUID.test(String(x)));
   const counts=new Map(ids.map(id=>[id,0]));
   if(ids.length){const rr=await supa('/rest/v1/promotion_redemptions?select=promotion_id,orders(payment_status,status)&promotion_id=in.('+ids.join(',')+')',{},true);if(!rr.ok)throw new Error('Could not load promotion usage');for(const x of await rr.json())if(counts.has(x.promotion_id)&&x.orders&&!['failed','refunded'].includes(x.orders.payment_status)&&x.orders.status!=='cancelled')counts.set(x.promotion_id,counts.get(x.promotion_id)+1);}
   return json(res,200,{promotions:rows.map(x=>({...x,redemption_count:counts.get(x.id)||0}))});
  }
  if(req.method==='POST'){
   const b=typeof req.body==='string'?JSON.parse(req.body):(req.body||{}),payload=parse(b,false);payload.created_by=admin.user.id;
   const r=await supa('/rest/v1/promotions',{method:'POST',headers:{Prefer:'return=representation'},body:JSON.stringify(payload)},true);
   if(!r.ok)throw new Error('Could not create promotion: '+(await r.text()).slice(0,200));
   const promotion=(await r.json())[0];
   let announcement={notified:0,pushSent:0,pushConfigured:false};
   if(promotion&&promotion.active){
    const discount=promotion.discount_type==='percentage'?Number(promotion.discount_value)+'% off':'₦'+Number(promotion.discount_value).toLocaleString('en-NG')+' off';
    const timing=promotion.starts_at&&Date.parse(promotion.starts_at)>Date.now()?' Starts '+new Date(promotion.starts_at).toLocaleString('en-NG')+'.':'';
    const expiry=promotion.ends_at?' Ends '+new Date(promotion.ends_at).toLocaleString('en-NG')+'.':'';
    try{
     announcement=await notifyAllCustomers({
      title:'New ShopMore offer: '+promotion.name,
      body:(promotion.description||promotion.name)+' — '+discount+' at ShopMore.'+timing+expiry,
      url:'/#/shop',
      tag:'shopmore-promotion-'+promotion.id,
      createdBy:admin.user.id
     });
    }catch(notificationError){console.warn('Promotion was created but customer announcements failed:',notificationError.message);}
   }
   return json(res,201,{promotion,announcement});
  }
  if(req.method==='PATCH'){
   const b=typeof req.body==='string'?JSON.parse(req.body):(req.body||{}),id=String(b.id||'');if(!UUID.test(id))throw new Error('A valid promotion identifier is required');
   const payload=parse(b,true);if(!Object.keys(payload).length)throw new Error('No promotion changes supplied');
   const r=await supa('/rest/v1/promotions?id=eq.'+encodeURIComponent(id),{method:'PATCH',headers:{Prefer:'return=representation'},body:JSON.stringify({...payload,updated_at:new Date().toISOString()})},true);
   if(!r.ok)throw new Error('Could not update promotion: '+(await r.text()).slice(0,200));
   const rows=await r.json();if(!rows.length)return json(res,404,{error:'Promotion not found'});
   return json(res,200,{promotion:rows[0]});
  }
  if(req.method==='DELETE'){
   const b=typeof req.body==='string'?JSON.parse(req.body):(req.body||{}),id=String(b.id||'');if(!UUID.test(id))throw new Error('A valid promotion identifier is required');
   const usage=await supa('/rest/v1/promotion_redemptions?select=id&promotion_id=eq.'+encodeURIComponent(id)+'&limit=1',{},true);
   if(!usage.ok)throw new Error('Could not verify promotion usage before deletion');
   if((await usage.json()).length)return json(res,409,{error:'This promotion has already been redeemed and cannot be deleted because it is part of order history. Pause it instead.'});
   const removed=await supa('/rest/v1/promotions?id=eq.'+encodeURIComponent(id),{method:'DELETE',headers:{Prefer:'return=representation'}},true);
   if(!removed.ok)throw new Error('Could not delete promotion: '+(await removed.text()).slice(0,200));
   const rows=await removed.json();if(!rows.length)return json(res,404,{error:'Promotion not found'});
   return json(res,200,{deleted:true,id});
  }
  return json(res,405,{error:'Method not allowed'});
 }catch(e){return json(res,400,{error:e.message||'Promotion action failed'});}
};
