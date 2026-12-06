const crypto=require('crypto');
const {json,requireUser,supa}=require('../_supabase');
module.exports=async function(req,res){
 const session=await requireUser(req,res);if(!session)return;
 if(req.method!=='POST')return json(res,405,{error:'Method not allowed'});
 let txRef='',orderId='',userId=session.user.id,claimed=false,releaseReservation=false;
 try{
  const secret=process.env.FLW_SECRET_KEY||process.env.FLUTTERWAVE_SECRET_KEY;
  if(!secret)return json(res,503,{error:'Flutterwave is not configured on the payment server. Set FLUTTERWAVE_SECRET_KEY in production.'});
  if(process.env.NODE_ENV==='production'&&/_TEST-/i.test(secret))return json(res,503,{error:'ShopMore is using a Flutterwave test secret key in production. Replace FLUTTERWAVE_SECRET_KEY with the LIVE secret key.'});
  const body=typeof req.body==='string'?JSON.parse(req.body):(req.body||{}),id=String(body.orderId||'');
  if(!id)throw new Error('Order id is required');
  const lookup=await supa('/rest/v1/orders?id=eq.'+encodeURIComponent(id)+'&user_id=eq.'+encodeURIComponent(userId)+'&select=*',{},true);
  if(!lookup.ok)throw new Error('Could not load your order');
  const order=(await lookup.json())[0];if(!order)throw new Error('Order not found');
  orderId=String(order.id);
  if(order.payment_provider!=='flutterwave'||order.payment_status!=='pending'||order.status!=='pending')throw new Error('This order is not awaiting Flutterwave payment');
  if(order.flutterwave_tx_ref)return json(res,409,{error:'A card payment session has already been created for this order. Do not start another payment or pay again. If you lost the payment page, contact ShopMore support with your order reference.'});
  if(!order.payment_expires_at||Date.parse(order.payment_expires_at)<=Date.now())throw new Error('Payment window expired. Please place a new order.');
  txRef='SMORD_'+String(order.id).replace(/-/g,'')+'_'+crypto.randomBytes(6).toString('hex');
  // Claim the order's single card-payment reference before contacting Flutterwave.
  // This conditional update prevents concurrent taps from creating duplicate payment sessions.
  const claimedResponse=await supa('/rest/v1/orders?id=eq.'+encodeURIComponent(order.id)+'&user_id=eq.'+encodeURIComponent(userId)+'&payment_status=eq.pending&flutterwave_tx_ref=is.null',{method:'PATCH',headers:{Prefer:'return=representation'},body:JSON.stringify({flutterwave_tx_ref:txRef})},true);
  if(!claimedResponse.ok)throw new Error('Could not reserve the secure payment session. Please contact ShopMore support before retrying.');
  const claimedRows=await claimedResponse.json();
  if(!claimedRows.length)return json(res,409,{error:'A card payment session is already reserved for this order. Do not pay again. Contact ShopMore support with your order reference.'});
  claimed=true;
    const origin=String(process.env.SITE_URL||('https://'+req.headers.host)).replace(/\/+$/,'');
  const payload={tx_ref:txRef,amount:Number(order.total).toFixed(2),currency:'NGN',payment_options:'card',redirect_url:origin+'/?payment=return',customer:{email:order.email,name:(order.first_name+' '+order.last_name).trim(),phonenumber:order.phone},customizations:{title:'ShopMore order payment',description:'Payment for ShopMore order '+order.id},meta:{order_id:order.id,purpose:'customer_order'}};
  const response=await fetch('https://api.flutterwave.com/v3/payments',{method:'POST',headers:{Authorization:'Bearer '+secret,'Content-Type':'application/json'},body:JSON.stringify(payload)});
  const result=await response.json().catch(()=>({}));
  if(!response.ok||result.status!=='success'||!result.data?.link){
   // Release only on a definitive client rejection. A network/5xx failure can be ambiguous,
   // so retain the reference rather than risk creating a second payment session.
   releaseReservation=response.status>=400&&response.status<500;
   const authFailure=response.status===401||/invalid authorization key|authorization required|unauthori[sz]ed/i.test(String(result.message||''));
   if(authFailure){
    const error=new Error('Flutterwave rejected ShopMore’s server key. Update FLUTTERWAVE_SECRET_KEY in Railway with the current LIVE secret key from Flutterwave Dashboard → Settings → API Keys.');
    error.statusCode=502;throw error;
   }
   const error=new Error(result.message||'Flutterwave could not start card checkout. Please try again.');
   error.statusCode=502;throw error;
  }
  return json(res,200,{paymentLink:result.data.link,txRef});
 }catch(e){
  // A failed upstream request must release the reserved reference so the customer can retry safely.
  if(claimed&&releaseReservation&&txRef&&orderId){
   try{
    await supa('/rest/v1/orders?id=eq.'+encodeURIComponent(orderId)+'&user_id=eq.'+encodeURIComponent(userId)+'&payment_status=eq.pending&flutterwave_tx_ref=eq.'+encodeURIComponent(txRef),{method:'PATCH',headers:{Prefer:'return=minimal'},body:JSON.stringify({flutterwave_tx_ref:null})},true);
   }catch(cleanupError){console.error('ShopMore Flutterwave retry reservation cleanup failed:',cleanupError.message);}
  }
  return json(res,e.statusCode||400,{error:e.message||'Could not start card payment'});
 }
};
