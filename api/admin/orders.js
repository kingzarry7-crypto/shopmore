const {json,requireAdmin,supa}=require('../_supabase');
const {notifyOrderUpdate}=require('../_order-notifications');
const {requestProductReviewsForOrder}=require('../_review-invitations');
module.exports=async function(req,res){
 const admin=await requireAdmin(req,res);if(!admin)return;
 if(req.method!=='PATCH')return json(res,405,{error:'Method not allowed'});
 try{
  const b=typeof req.body==='string'?JSON.parse(req.body):(req.body||{}),id=String(b.id||''),status=String(b.status||'');
  if(!id||!['pending','processing','shipped','delivered','cancelled'].includes(status))throw new Error('Invalid fulfilment status');
  const old=await supa('/rest/v1/orders?id=eq.'+encodeURIComponent(id)+'&select=id,user_id,tracking_code,status,payment_status,stock_reserved',{},true);
  if(!old.ok)throw new Error('Order lookup failed');const rows=await old.json();if(!rows.length)throw new Error('Order not found');const before=rows[0];
  if(['processing','shipped','delivered'].includes(status)&&before.payment_status!=='paid'){throw new Error('Flutterwave must confirm the order payment before it can be processed or dispatched');}
  const r=await supa('/rest/v1/rpc/update_order_fulfilment_with_history',{
   method:'POST',
   headers:{Prefer:'return=representation'},
   body:JSON.stringify({
    p_order_id:id,
    p_status:status,
    p_changed_by:admin.user.id,
    p_changed_by_email:String(admin.user.email||'').toLowerCase()
   })
  },true);
  if(!r.ok)throw new Error((await r.text()).slice(0,300)||'Order update failed');
  const result=await r.json();
  if(result&&result.changed!==false){
   const labels={pending:'received',processing:'being processed',shipped:'shipped',delivered:'delivered',cancelled:'cancelled'};
   const reference=before.tracking_code||String(before.id).slice(0,8).toUpperCase();
   await notifyOrderUpdate({
    userId:before.user_id,
    adminId:admin.user.id,
    orderId:id,
    title:'Order status update',
    body:'Your ShopMore order '+reference+' is now '+(labels[status]||status)+'. You can view your order details in your account.',
    eventKey:status+'-'+(result.changed_at||Date.now())
   });
   if(status==='delivered'&&before.status!=='delivered'){
    await requestProductReviewsForOrder(id).catch(error=>console.warn('ShopMore review invitation could not be sent:',error.message));
   }
  }
  return json(res,200,{result});
 }catch(e){return json(res,400,{error:e.message||'Order update failed'});}
};