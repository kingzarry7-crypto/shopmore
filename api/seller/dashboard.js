const { json, requireUser, supa, getSeller, activeSeller } = require('../_seller');
module.exports=async function(req,res) {
  const session=await requireUser(req,res); if(!session) return;
  if(req.method!=='GET') return json(res,405,{error:'Method not allowed'});
  try {
    const seller=await getSeller(session);
    if(!seller) return json(res,404,{error:'Seller account not found'});
    const [productsR,itemsR,commissionsR]=await Promise.all([
      supa('/rest/v1/products?seller_id=eq.'+encodeURIComponent(session.user.id)+'&select=id,slug,title,price,stock,active,created_at&order=created_at.desc',{},true),
      supa('/rest/v1/order_items?seller_id=eq.'+encodeURIComponent(session.user.id)+'&select=id,order_id,product_id,title,price,quantity,size,color,order:orders(id,status,payment_status,first_name,last_name,phone,city,state,created_at,delivery_status,delivery_courier,delivery_tracking_reference)&order=order_id.desc',{},true),
      supa('/rest/v1/seller_commissions?seller_id=eq.'+encodeURIComponent(session.user.id)+'&select=gross_amount,commission_amount,seller_net,payout_status,created_at',{},true)
    ]);
    if(!productsR.ok||!itemsR.ok||!commissionsR.ok) throw new Error('Could not load seller dashboard');
    const products=await productsR.json(),items=await itemsR.json(),commissions=await commissionsR.json();
    const sales=commissions.reduce((s,x)=>s+Number(x.gross_amount||0),0);
    const commission=commissions.reduce((s,x)=>s+Number(x.commission_amount||0),0);
    const earnings=commissions.reduce((s,x)=>s+Number(x.seller_net||0),0);
    const pendingPayout=commissions.filter(x=>x.payout_status==='pending').reduce((s,x)=>s+Number(x.seller_net||0),0);
    return json(res,200,{seller,active:activeSeller(seller),products,orders:items,summary:{productCount:products.length,orderItemCount:items.length,grossSales:sales,shopMoreCommission:commission,sellerEarnings:earnings,pendingPayout}});
  } catch(e) { return json(res,500,{error:e.message||'Seller dashboard failed'}); }
};
