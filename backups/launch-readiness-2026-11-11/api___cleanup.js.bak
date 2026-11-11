const {supa}=require('./_supabase');

async function cleanupExpiredOrders(){
  const now=new Date().toISOString();
  const legacyMinutes=Math.max(1,Number(process.env.OPAY_EXPIRE_MINUTES||30));
  const cutoff=new Date(Date.now()-legacyMinutes*60*1000).toISOString();
  const r=await supa(
    '/rest/v1/orders?status=eq.pending&payment_method=eq.opay&payment_status=eq.pending&stock_reserved=eq.true&or='+
    encodeURIComponent('(payment_expires_at.lt.'+now+',and(payment_expires_at.is.null,created_at.lt.'+cutoff+'))')+'&payment_reference=is.null&select=id&limit=50',
    {},
    true
  );
  if(!r.ok)throw new Error('Could not load expired orders');
  const rows=await r.json();
  let released=0;
  for(const o of rows){
    const rel=await supa('/rest/v1/rpc/release_order_stock',{
      method:'POST',
      headers:{Prefer:'return=minimal'},
      body:JSON.stringify({p_order_id:o.id})
    },true);
    if(rel.ok){
      await supa('/rest/v1/orders?id=eq.'+encodeURIComponent(o.id),{
        method:'PATCH',
        headers:{Prefer:'return=minimal'},
        body:JSON.stringify({payment_status:'failed'})
      },true);
      released++;
    }
  }
  return {released,scanned:rows.length};
}

module.exports={cleanupExpiredOrders};
