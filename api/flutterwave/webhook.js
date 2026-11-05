const { json, supa } = require('../_supabase');
async function verifyActiveSubscription(secret,email,planId) {
  const query=new URLSearchParams({email,plan:String(planId),status:'active'});
  const r=await fetch('https://api.flutterwave.com/v3/subscriptions?'+query.toString(),{headers:{Authorization:'Bearer '+secret,Accept:'application/json'}});
  const j=await r.json().catch(()=>({}));
  if(!r.ok || j.status!=='success' || !Array.isArray(j.data)) return false;
  return j.data.some(function(s){return String(s.plan)===String(planId) && String(s.status).toLowerCase()==='active' && String(s.customer?.customer_email||'').toLowerCase()===email;});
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
  if(String(req.headers['verif-hash'] || '')!==expected) return json(res,401,{error:'Invalid webhook signature'});
  try {
    const body=typeof req.body==='string'?JSON.parse(req.body):(req.body||{});
    const event=String(body.event || '');
    const data=body.data || {};
    if(event==='subscription.cancelled') {
      const email=String(data.customer?.email || '').toLowerCase();
      const planId=String(data.plan?.id || '');
      if(email && planId && planId===String(process.env.FLW_SELLER_PLAN_ID || '')) await supa('/rest/v1/seller_accounts?flutterwave_customer_email=eq.'+encodeURIComponent(email)+'&flutterwave_plan_id=eq.'+encodeURIComponent(planId),{
        method:'PATCH',headers:{Prefer:'return=minimal'},body:JSON.stringify({subscription_status:'cancelled'})
      },true);
      return json(res,200,{ok:true});
    }
    if(event!=='charge.completed' || !data.id) return json(res,200,{ok:true,ignored:true});
    const secret=process.env.FLW_SECRET_KEY || process.env.FLUTTERWAVE_SECRET_KEY;
    if(!secret) throw new Error('Flutterwave secret key is not configured');
    const tx=await verifyTransaction(secret,data.id);
    if(tx.status!=='successful' || String(tx.currency).toUpperCase()!=='NGN' || Number(tx.amount)!==5000) return json(res,200,{ok:true,ignored:true});
    const ref=String(tx.tx_ref || data.tx_ref || '');
    const invoiceR=await supa('/rest/v1/seller_subscription_invoices?tx_ref=eq.'+encodeURIComponent(ref)+'&select=seller_id,amount,status',{},true);
    if(!invoiceR.ok) throw new Error('Could not locate seller subscription invoice');
    const invoices=await invoiceR.json();
    if(invoices[0] && Number(invoices[0].amount)!==5000) return json(res,200,{ok:true,ignored:true});
    let sellerId=invoices[0]?.seller_id;
    if(!sellerId) {
      const email=String(tx.customer?.email || data.customer?.email || '').toLowerCase();
      const planId=String(process.env.FLW_SELLER_PLAN_ID || '');
      if(!email || !planId || !await verifyActiveSubscription(secret,email,planId)) return json(res,200,{ok:true,ignored:true});
      const sr=await supa('/rest/v1/seller_accounts?flutterwave_customer_email=eq.'+encodeURIComponent(email)+'&flutterwave_plan_id=eq.'+encodeURIComponent(planId)+'&select=user_id',{},true);
      if(!sr.ok) throw new Error('Could not locate seller subscription');
      sellerId=(await sr.json())[0]?.user_id;
    }
    if(!sellerId) return json(res,200,{ok:true,ignored:true});
    const paidAt=tx.created_at || new Date().toISOString();
    const applied=await supa('/rest/v1/rpc/apply_seller_subscription_payment',{
      method:'POST',headers:{Prefer:'return=representation'},
      body:JSON.stringify({p_seller_id:sellerId,p_transaction_id:Number(tx.id),p_tx_ref:ref,p_amount:Number(tx.amount),p_currency:tx.currency,p_paid_at:paidAt})
    },true);
    if(!applied.ok) throw new Error('Could not activate seller subscription: '+(await applied.text()).slice(0,200));
    return json(res,200,{ok:true,result:await applied.json()});
  } catch(e) { return json(res,500,{error:e.message || 'Webhook processing failed'}); }
};
