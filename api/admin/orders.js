const {json,requireAdmin,supa}=require('../_supabase');
module.exports=async function(req,res){
 const admin=await requireAdmin(req,res);if(!admin)return;
 if(req.method!=='PATCH')return json(res,405,{error:'Method not allowed'});
 try{
  const b=typeof req.body==='string'?JSON.parse(req.body):(req.body||{}),id=String(b.id||''),status=String(b.status||'');
  if(!id||!['pending','paid','processing','shipped','delivered','cancelled'].includes(status))throw new Error('Invalid order update');
  const old=await supa('/rest/v1/orders?id=eq.'+encodeURIComponent(id)+'&select=id,status,payment_status,payment_method,payment_reference,stock_reserved',{},true);
  if(!old.ok)throw new Error('Order lookup failed');const rows=await old.json();if(!rows.length)throw new Error('Order not found');const before=rows[0];
  if(before.payment_method==='opay'&&['paid','processing','shipped','delivered'].includes(status)&&!String(before.payment_reference||'').trim())throw new Error('Verify the bank transfer and record its transfer reference before marking this order paid or processing');
  if(status==='cancelled'&&before.stock_reserved&&before.payment_status!=='paid'){
    const rel=await supa('/rest/v1/rpc/release_order_stock',{method:'POST',headers:{Prefer:'return=minimal'},body:JSON.stringify({p_order_id:id})},true);
    if(!rel.ok)throw new Error((await rel.text()).slice(0,300)||'Could not release stock');
  }
  const patch={status};if(status==='paid'||status==='processing'||status==='shipped'||status==='delivered')patch.payment_status='paid';
  const r=await supa('/rest/v1/orders?id=eq.'+encodeURIComponent(id),{method:'PATCH',headers:{Prefer:'return=representation'},body:JSON.stringify(patch)},true);
  if(!r.ok)throw new Error(await r.text());return json(res,200,{order:(await r.json())[0]});
 }catch(e){return json(res,400,{error:e.message||'Order update failed'});}
};
