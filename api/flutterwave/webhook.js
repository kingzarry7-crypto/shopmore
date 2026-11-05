const { json, supa } = require('../_supabase');
async function verifyTransaction(secret,id) {
  const r=await fetch('https://api.flutterwave.com/v3/transactions/'+encodeURIComponent(String(id))+'/verify',{
    headers:{Authorization:'Bearer '+secret,Accept:'application/json'}
  });
  const j=await r.json().catch(()=>({}));
  if(!r.ok || j.status!=='success' || !j.data) throw new Error('Flutterwave transaction verification failed');
  return j.data;
}
module.exports=async function(req,res) {
  if(req.method!=='POST') return json(res,405,{error:'Method not allowed'});
  const expected=String(process.env.FLW_WEBHOOK_SECRET_HASH || process.env.FLUTTERWAVE_WEBHOOK_SECRET_HASH || '');
  if(!expected) return json(res,503,{error:'Flutterwave webhook secret is not configured'});
  if(String(req.headers['verif-hash'] || '')!==expected) return json(res,401,{error:'Invalid webhook signature'});
  try {
    const body=typeof req.body==='string'?JSON.parse(req.body):(req.body||{});
    const event=String(body.event || ''),data=body.data||{};
    if(event!=='charge.completed'||!data.id)return json(res,200,{ok:true,ignored:true});
    const secret=process.env.FLW_SECRET_KEY||process.env.FLUTTERWAVE_SECRET_KEY;
    if(!secret)throw new Error('Flutterwave secret key is not configured');
    const tx=await verifyTransaction(secret,data.id);
    if(String(tx.status).toLowerCase()!=='successful'||String(tx.currency).toUpperCase()!=='NGN'||String(tx.payment_type||'').toLowerCase()!=='card')return json(res,200,{ok:true,ignored:true});
    const ref=String(tx.tx_ref||data.tx_ref||'');
    if(!ref)return json(res,200,{ok:true,ignored:true});

    // Seller subscriptions are one-time monthly NGN 5,000 payments.
    const invoiceR=await supa('/rest/v1/seller_subscription_invoices?tx_ref=eq.'+encodeURIComponent(ref)+'&select=seller_id,amount,status',{},true);
    if(!invoiceR.ok)throw new Error('Could not locate seller subscription invoice');
    const invoices=await invoiceR.json();
    if(invoices.length){
      const invoice=invoices[0];
      if(Number(invoice.amount)!==5000||Number(tx.amount)!==5000)return json(res,200,{ok:true,ignored:true});
      const applied=await supa('/rest/v1/rpc/apply_seller_subscription_payment',{
        method:'POST',headers:{Prefer:'return=representation'},
        body:JSON.stringify({p_seller_id:invoice.seller_id,p_transaction_id:Number(tx.id),p_tx_ref:ref,p_amount:Number(tx.amount),p_currency:tx.currency,p_paid_at:tx.created_at||new Date().toISOString()})
      },true);
      if(!applied.ok)throw new Error('Could not activate seller subscription: '+(await applied.text()).slice(0,200));
      return json(res,200,{ok:true,type:'seller_subscription',result:await applied.json()});
    }

    // Customer card orders are only marked paid after Flutterwave's server-side verification.
    const orderR=await supa('/rest/v1/orders?flutterwave_tx_ref=eq.'+encodeURIComponent(ref)+'&payment_provider=eq.flutterwave&select=id,total,payment_status,status',{},true);
    if(!orderR.ok)throw new Error('Could not locate ShopMore order');
    const orders=await orderR.json(),order=orders[0];
    if(!order)return json(res,200,{ok:true,ignored:true});
    if(Number(tx.amount)!==Number(order.total))return json(res,200,{ok:true,ignored:true,reason:'amount_mismatch'});
    if(order.payment_status==='paid')return json(res,200,{ok:true,alreadyPaid:true});
    if(order.payment_status!=='pending'||order.status!=='pending')return json(res,200,{ok:true,ignored:true,reason:'order_not_pending'});
    const paid=await supa('/rest/v1/orders?id=eq.'+encodeURIComponent(order.id)+'&payment_status=eq.pending',{
      method:'PATCH',headers:{Prefer:'return=representation'},
      body:JSON.stringify({payment_status:'paid',status:'paid'})
    },true);
    if(!paid.ok)throw new Error('Could not mark verified order payment: '+(await paid.text()).slice(0,200));
    return json(res,200,{ok:true,type:'customer_order',orderId:order.id,paid:true});
  } catch(e) { return json(res,500,{error:e.message||'Webhook processing failed'}); }
};
