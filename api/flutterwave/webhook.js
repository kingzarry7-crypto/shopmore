const crypto = require('crypto');
const { json, supa } = require('../_supabase');
function timingSafeStringEqual(a, b) {
  const left = Buffer.from(String(a), 'utf8');
  const right = Buffer.from(String(b), 'utf8');
  return left.length === right.length && crypto.timingSafeEqual(left, right);
}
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
  if(!timingSafeStringEqual(req.headers['verif-hash'] || '', expected)) return json(res,401,{error:'Invalid webhook signature'});
  try {
    const body=typeof req.body==='string'?JSON.parse(req.body):(req.body||{});
    const event=String(body.event || ''),data=body.data||{};
    if(event!=='charge.completed'||!data.id)return json(res,200,{ok:true,ignored:true});
    const secret=process.env.FLW_SECRET_KEY||process.env.FLUTTERWAVE_SECRET_KEY;
    if(!secret)throw new Error('Flutterwave secret key is not configured');
    const tx=await verifyTransaction(secret,data.id);
    if(String(tx.status).toLowerCase()!=='successful'||String(tx.currency).toUpperCase()!=='NGN'||String(tx.payment_type||'').toLowerCase()!=='card')return json(res,200,{ok:true,ignored:true});
    const ref=String(tx.tx_ref||data.tx_ref||'');
    if(!/^SMORD_/.test(ref))return json(res,200,{ok:true,ignored:true});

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
