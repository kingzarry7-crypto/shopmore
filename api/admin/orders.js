const {json,requireAdmin,supa}=require('../_supabase');
module.exports=async function(req,res){
 const admin=await requireAdmin(req,res);if(!admin)return;
 if(req.method!=='PATCH')return json(res,405,{error:'Method not allowed'});
 try{
  const b=typeof req.body==='string'?JSON.parse(req.body):(req.body||{}),id=String(b.id||''),status=String(b.status||'');
  if(!id||!['pending','processing','shipped','delivered','cancelled'].includes(status))throw new Error('Invalid fulfilment status');
  const old=await supa('/rest/v1/orders?id=eq.'+encodeURIComponent(id)+'&select=id,status,payment_status,payment_method,payment_provider,payment_reference,stock_reserved',{},true);
  if(!old.ok)throw new Error('Order lookup failed');const rows=await old.json();if(!rows.length)throw new Error('Order not found');const before=rows[0];
  if(status==='cancelled'&&before.stock_reserved&&before.payment_status!=='paid'){
    const rel=await supa('/rest/v1/rpc/release_order_stock',{method:'POST',headers:{Prefer:'return=minimal'},body:JSON.stringify({p_order_id:id})},true);
    if(!rel.ok)throw new Error((await rel.text()).slice(0,300)||'Could not release stock');
  }
  if(['processing','shipped','delivered'].includes(status)&&before.payment_method==='opay'&&before.payment_provider&&before.payment_status!=='paid'){if(!before.payment_reference)throw new Error('A submitted transfer reference is required; verify the funds before processing');throw new Error('Verify the manual transfer in the receiving account before processing or dispatching this order');}
  const r=await supa('/rest/v1/rpc/update_order_fulfilment_with_history',{
   method:'POST',
   headers:{Prefer:'return=representation'},
   body:JSON.stringify({
    p_order_id:id,
    p_status:status,
    p_changed_by:admin.user.id,
    p_changed_by_email:String(admin.user.email||'').toLowerCase()
   })
  },true);
  if(!r.ok)throw new Error((await r.text()).slice(0,300)||'Order update failed');
  return json(res,200,{result:await r.json()});
 }catch(e){return json(res,400,{error:e.message||'Order update failed'});}
};
