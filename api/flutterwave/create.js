const crypto=require('crypto');
const {json,requireUser,supa}=require('../_supabase');
module.exports=async function(req,res){
 const session=await requireUser(req,res);if(!session)return;
 if(req.method!=='POST')return json(res,405,{error:'Method not allowed'});
 try{
  const secret=process.env.FLW_SECRET_KEY||process.env.FLUTTERWAVE_SECRET_KEY;
  if(!secret)return json(res,503,{error:'Flutterwave is not configured on the payment server'});
  const body=typeof req.body==='string'?JSON.parse(req.body):(req.body||{}),id=String(body.orderId||'');
  if(!id)throw new Error('Order id is required');
  const lookup=await supa('/rest/v1/orders?id=eq.'+encodeURIComponent(id)+'&user_id=eq.'+encodeURIComponent(session.user.id)+'&select=*',{},true);
  if(!lookup.ok)throw new Error('Could not load your order');
  const order=(await lookup.json())[0];if(!order)throw new Error('Order not found');
  if(order.payment_provider!=='flutterwave'||order.payment_status!=='pending'||order.status!=='pending')throw new Error('This order is not awaiting Flutterwave payment');
  if(order.flutterwave_tx_ref)return json(res,409,{error:'A Flutterwave payment session has already been created for this order. Do not start another payment or pay again. If you lost the payment page, contact ShopMore support with your order reference.'});
  if(!order.payment_expires_at||Date.parse(order.payment_expires_at)<=Date.now())throw new Error('Payment window expired. Please place a new order.');
  const txRef='SMORD_'+String(order.id).replace(/-/g,'')+'_'+crypto.randomBytes(6).toString('hex');
  // Claim the order's single Flutterwave payment reference before contacting Flutterwave.
  // This conditional update prevents concurrent retries from creating multiple charge sessions.
  const claimed=await supa('/rest/v1/orders?id=eq.'+encodeURIComponent(order.id)+'&user_id=eq.'+encodeURIComponent(session.user.id)+'&payment_status=eq.pending&flutterwave_tx_ref=is.null',{method:'PATCH',headers:{Prefer:'return=representation'},body:JSON.stringify({flutterwave_tx_ref:txRef})},true);
  if(!claimed.ok)throw new Error('Could not reserve the secure payment session. Please contact ShopMore support before retrying.');
  const claimedRows=await claimed.json();
  if(!claimedRows.length)return json(res,409,{error:'A Flutterwave payment session is already reserved for this order. Do not pay again. Contact ShopMore support with your order reference.'});
  // Always return customers to the verified ShopMore custom domain; never trust host headers or deployment URLs.\n  const origin='https://shopmore.best';
  // Intentionally omit a per-transaction method override: Flutterwave's account-level Payment Methods
  // settings control the hosted page, so enabled card and bank-transfer options appear
  // without ShopMore overriding the merchant's dashboard configuration.
  const payload={tx_ref:txRef,amount:Number(order.total).toFixed(2),currency:'NGN',redirect_url:origin+'/?payment=return',customer:{email:order.email,name:(order.first_name+' '+order.last_name).trim(),phonenumber:order.phone},customizations:{title:'ShopMore order payment',description:'Payment for ShopMore order '+order.id},meta:{order_id:order.id,purpose:'customer_order'}};
  const response=await fetch('https://api.flutterwave.com/v3/payments',{method:'POST',headers:{Authorization:'Bearer '+secret,'Content-Type':'application/json'},body:JSON.stringify(payload)});
  const result=await response.json().catch(()=>({}));
  if(!response.ok||result.status!=='success'||!result.data?.link)throw new Error(result.message||'Flutterwave could not start checkout');
  return json(res,200,{paymentLink:result.data.link,txRef});
 }catch(e){return json(res,400,{error:e.message||'Could not start Flutterwave payment'});}
};
