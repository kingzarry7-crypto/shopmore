const { json, requireUser, supa, getSeller } = require('../_seller');
module.exports = async function(req,res) {
  const session = await requireUser(req,res); if (!session) return;
  if (req.method !== 'POST') return json(res,405,{error:'Method not allowed'});
  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
    const name = String(body.businessName || '').trim().slice(0,120);
    const phone = String(body.phone || session.user.phone || '').trim().slice(0,40);
    if (name.length < 2) return json(res,400,{error:'Enter your business name'});
    let seller = await getSeller(session);
    if (seller) {
      const update = await supa('/rest/v1/seller_accounts?user_id=eq.'+encodeURIComponent(session.user.id),{
        method:'PATCH',headers:{Prefer:'return=representation'},body:JSON.stringify({business_name:name,contact_phone:phone,flutterwave_customer_email:session.user.email})
      },true);
      if(!update.ok) throw new Error('Could not update seller application');
      seller=(await update.json())[0];
    } else {
      const create = await supa('/rest/v1/seller_accounts',{
        method:'POST',headers:{Prefer:'return=representation'},body:JSON.stringify({
          user_id:session.user.id,business_name:name,contact_phone:phone,
          flutterwave_customer_email:session.user.email,seller_status:'pending',subscription_status:'inactive'
        })
      },true);
      if(!create.ok) throw new Error('Could not create seller application: '+(await create.text()).slice(0,200));
      seller=(await create.json())[0];
    }
    return json(res,200,{seller});
  } catch(e) { return json(res,400,{error:e.message || 'Seller application failed'}); }
};
