const {json,requireUser,supa}=require('../_supabase');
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
  if(!/^\d+$/.test(id)||!/^SM(?:ORD|SELLER)_/.test(ref))throw new Error('Invalid payment verification reference');
  const tx=await verifyTransaction(secret,id);
  if(String(tx.tx_ref||'')!==ref)throw new Error('Payment reference does not match');
  if(String(tx.status).toLowerCase()!=='successful'||String(tx.currency).toUpperCase()!=='NGN'||String(tx.payment_type||'').toLowerCase()!=='card')return json(res,200,{paid:false,status:tx.status||'pending'});
  const invoiceR=await supa('/rest/v1/seller_subscription_invoices?tx_ref=eq.'+encodeURIComponent(ref)+'&seller_id=eq.'+encodeURIComponent(session.user.id)+'&select=seller_id,amount',{},true);
  if(!invoiceR.ok)throw new Error('Could not verify seller subscription');
  const invoices=await invoiceR.json();
  if(invoices.length){
   if(Number(invoices[0].amount)!==5000||Number(tx.amount)!==5000)throw new Error('Seller subscription amount does not match');
   const applied=await supa('/rest/v1/rpc/apply_seller_subscription_payment',{method:'POST',headers:{Prefer:'return=representation'},body:JSON.stringify({p_seller_id:session.user.id,p_transaction_id:Number(tx.id),p_tx_ref:ref,p_amount:Number(tx.amount),p_currency:tx.currency,p_paid_at:tx.created_at||new Date().toISOString()})},true);
   if(!applied.ok)throw new Error('Could not activate seller subscription: '+(await applied.text()).slice(0,200));
   return json(res,200,{paid:true,type:'seller_subscription',result:await applied.json()});
  }
  const orderR=await supa('/rest/v1/orders?flutterwave_tx_ref=eq.'+encodeURIComponent(ref)+'&user_id=eq.'+encodeURIComponent(session.user.id)+'&payment_provider=eq.flutterwave&select=id,total,payment_status,status',{},true);
  if(!orderR.ok)throw new Error('Could not find your order');
  const order=(await orderR.json())[0];
  if(!order)return json(res,404,{error:'Payment order not found'});
  if(Number(tx.amount)!==Number(order.total))throw new Error('Paid amount does not match the order total');
  if(order.payment_status==='paid')return json(res,200,{paid:true,type:'customer_order',orderId:order.id,alreadyPaid:true});
  if(order.payment_status!=='pending'||order.status!=='pending')throw new Error('Order is no longer awaiting payment');
  const paid=await supa('/rest/v1/orders?id=eq.'+encodeURIComponent(order.id)+'&user_id=eq.'+encodeURIComponent(session.user.id)+'&payment_status=eq.pending',{method:'PATCH',headers:{Prefer:'return=representation'},body:JSON.stringify({payment_status:'paid',status:'paid'})},true);
  if(!paid.ok)throw new Error('Could not confirm verified order payment');
  const rows=await paid.json();
  if(!rows.length)return json(res,200,{paid:true,type:'customer_order',orderId:order.id,alreadyPaid:true});
  return json(res,200,{paid:true,type:'customer_order',orderId:order.id});
 }catch(e){return json(res,400,{error:e.message||'Payment verification failed'});}
};
