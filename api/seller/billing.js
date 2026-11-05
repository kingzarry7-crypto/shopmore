const crypto = require('crypto');
const { json, requireUser, supa, getSeller, activeSeller } = require('../_seller');
module.exports = async function(req,res) {
  const session = await requireUser(req,res); if (!session) return;
  try {
    const seller = await getSeller(session);
    if (!seller) return json(res,404,{error:'Complete seller registration first'});
    if (req.method === 'GET') return json(res,200,{seller,active:activeSeller(seller),monthlyFee:5000,commissionRate:0.05});
    if (req.method !== 'POST') return json(res,405,{error:'Method not allowed'});
    const secret = process.env.FLW_SECRET_KEY || process.env.FLUTTERWAVE_SECRET_KEY;
    const planId = String(process.env.FLW_SELLER_PLAN_ID || '');
    if (!secret || !planId) return json(res,503,{error:'Flutterwave is not configured. Add FLW_SECRET_KEY and FLW_SELLER_PLAN_ID to Railway Variables.'});
    await supa('/rest/v1/seller_accounts?user_id=eq.'+encodeURIComponent(session.user.id),{method:'PATCH',headers:{Prefer:'return=minimal'},body:JSON.stringify({flutterwave_plan_id:planId,flutterwave_customer_email:session.user.email})},true);
    const txRef = 'SMSELLER_' + session.user.id.replace(/-/g,'').slice(0,12) + '_' + Date.now().toString(36) + '_' + crypto.randomBytes(4).toString('hex');
    const invoice = await supa('/rest/v1/seller_subscription_invoices',{
      method:'POST',headers:{Prefer:'return=representation'},
      body:JSON.stringify({seller_id:session.user.id,tx_ref:txRef,amount:5000,currency:'NGN',status:'pending'})
    },true);
    if(!invoice.ok) throw new Error('Could not create subscription invoice');
    const origin = String(process.env.SITE_URL || 'https://shopmore.com').replace(/\/$/,'');
    const payload = {
      tx_ref:txRef,amount:5000,currency:'NGN',redirect_url:origin+'/seller.html?payment=return',
      payment_plan:Number(planId),customer:{email:session.user.email,name:seller.business_name},
      customizations:{title:'ShopMore Seller Subscription',description:'Monthly seller subscription',logo:origin+'/assets/shop-more-mark.svg'},
      meta:{seller_id:session.user.id,purpose:'seller_subscription'}
    };
    const response = await fetch('https://api.flutterwave.com/v3/payments',{
      method:'POST',headers:{Authorization:'Bearer '+secret,'Content-Type':'application/json'},body:JSON.stringify(payload)
    });
    const result = await response.json().catch(()=>({}));
    if(!response.ok || result.status!=='success' || !result.data?.link) {
      await supa('/rest/v1/seller_subscription_invoices?tx_ref=eq.'+encodeURIComponent(txRef),{method:'PATCH',body:JSON.stringify({status:'failed'})},true);
      throw new Error(result.message || 'Flutterwave could not start checkout');
    }
    await supa('/rest/v1/seller_subscription_invoices?tx_ref=eq.'+encodeURIComponent(txRef),{
      method:'PATCH',headers:{Prefer:'return=minimal'},body:JSON.stringify({payment_link:result.data.link})
    },true);
    return json(res,200,{paymentLink:result.data.link,txRef,amount:5000,currency:'NGN'});
  } catch(e) { return json(res,400,{error:e.message || 'Could not start seller subscription'}); }
};
