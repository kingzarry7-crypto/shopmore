const {json,requireUser,supa}=require('../_supabase');
const { notifyOrderPayment } = require('../_order-notifications');
async function verifyTransaction(secret,id){
 const r=await fetch('https://api.flutterwave.com/v3/transactions/'+encodeURIComponent(String(id))+'/verify',{headers:{Authorization:'Bearer '+secret,Accept:'application/json'}});
 const j=await r.json().catch(()=>({}));
 if(!r.ok||j.status!=='success'||!j.data)throw new Error('Flutterwave transaction verification failed');
 return j.data;
}
module.exports=async function(req,res){
 const session=await requireUser(req,res);if(!session)return;
 if(req.method!=='GET')return json(res,405,{error:'Method not allowed'});
 try{
  const secret=process.env.FLW_SECRET_KEY||process.env.FLUTTERWAVE_SECRET_KEY;
  if(!secret)return json(res,503,{error:'Flutterwave is not configured'});
  const id=String(req.query.transaction_id||''),ref=String(req.query.tx_ref||'');
  if(!/^\d+$/.test(id)||!/^SMORD_/.test(ref))throw new Error('Invalid payment verification reference');
  const tx=await verifyTransaction(secret,id);
  if(String(tx.tx_ref||'')!==ref)throw new Error('Payment reference does not match');
  if(String(tx.currency).toUpperCase()!=='NGN')return json(res,200,{paid:false,status:'currency_mismatch'});
  const orderR=await supa('/rest/v1/orders?flutterwave_tx_ref=eq.'+encodeURIComponent(ref)+'&user_id=eq.'+encodeURIComponent(session.user.id)+'&payment_provider=eq.flutterwave&select=id,total,payment_status,status,stock_reserved',{},true);
  if(!orderR.ok)throw new Error('Could not find your order');
  const order=(await orderR.json())[0];
  if(!order)return json(res,404,{error:'Payment order not found'});
  if(Number(tx.amount)!==Number(order.total))throw new Error('Paid amount does not match the order total');
  const txStatus=String(tx.status||'').toLowerCase();
  if(txStatus==='failed'||txStatus==='cancelled'){
   if(order.payment_status==='failed'||order.status==='cancelled')return json(res,200,{paid:false,status:'failed',alreadyProcessed:true});
   if(order.payment_status!=='pending'||order.status!=='pending')return json(res,200,{paid:false,status:order.payment_status||order.status});
   const failed=await supa('/rest/v1/orders?id=eq.'+encodeURIComponent(order.id)+'&user_id=eq.'+encodeURIComponent(session.user.id)+'&payment_status=eq.pending&status=eq.pending',{method:'PATCH',headers:{Prefer:'return=representation'},body:JSON.stringify({payment_status:'failed',status:'cancelled'})},true);
   if(!failed.ok)throw new Error('Could not update failed order status');
   const failedRows=await failed.json();
   if(failedRows.length){
    // The failed state is committed before release; a concurrent paid update cannot be overwritten.
    if(order.stock_reserved){const released=await supa('/rest/v1/rpc/release_order_stock',{method:'POST',headers:{Prefer:'return=minimal'},body:JSON.stringify({p_order_id:order.id})},true);if(!released.ok)console.warn('ShopMore failed-payment stock release needs retry:',(await released.text()).slice(0,180));}
    await notifyOrderPayment({orderId:order.id,event:'failed'});
   }
   return json(res,200,{paid:false,status:'failed',orderId:order.id});
  }
  if(txStatus!=='successful')return json(res,200,{paid:false,status:tx.status||'pending'});
  if(order.payment_status==='paid')return json(res,200,{paid:true,type:'customer_order',orderId:order.id,alreadyPaid:true});
  if(order.payment_status!=='pending'||order.status!=='pending')throw new Error('Order is no longer awaiting payment');
  const paid=await supa('/rest/v1/orders?id=eq.'+encodeURIComponent(order.id)+'&user_id=eq.'+encodeURIComponent(session.user.id)+'&payment_status=eq.pending&status=eq.pending',{method:'PATCH',headers:{Prefer:'return=representation'},body:JSON.stringify({payment_status:'paid',status:'paid'})},true);
  if(!paid.ok)throw new Error('Could not confirm verified order payment');
  const rows=await paid.json();
  if(!rows.length)return json(res,200,{paid:true,type:'customer_order',orderId:order.id,alreadyPaid:true});
  await notifyOrderPayment({orderId:order.id,event:'success'});
  return json(res,200,{paid:true,type:'customer_order',orderId:order.id});
 }catch(e){return json(res,400,{error:e.message||'Payment verification failed'});}
};
