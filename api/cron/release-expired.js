const {json,supa}=require('../_supabase');
module.exports=async function(req,res){
 const secret=String(process.env.CRON_SECRET||'');
 const auth=String(req.headers.authorization||'');
 if(secret&&auth!=='Bearer '+secret)return json(res,401,{error:'Unauthorized'});
 if(req.method!=='GET'&&req.method!=='POST')return json(res,405,{error:'Method not allowed'});
 try{
  const cutoff=new Date(Date.now()-Number(process.env.OPAY_EXPIRE_MINUTES||30)*60*1000).toISOString();
  const r=await supa('/rest/v1/orders?status=eq.pending&payment_method=eq.opay&payment_status=eq.pending&stock_reserved=eq.true&created_at=lt.'+encodeURIComponent(cutoff)+'&select=id',{},true);
  if(!r.ok)throw new Error('Could not load expired orders');
  const rows=await r.json();let released=0;
  for(const o of rows){
    const rel=await supa('/rest/v1/rpc/release_order_stock',{method:'POST',headers:{Prefer:'return=minimal'},body:JSON.stringify({p_order_id:o.id})},true);
    if(rel.ok){
      await supa('/rest/v1/orders?id=eq.'+encodeURIComponent(o.id),{method:'PATCH',headers:{Prefer:'return=minimal'},body:JSON.stringify({payment_status:'failed'})},true);
      released++;
    }
  }
  return json(res,200,{ok:true,released,scanned:rows.length});
 }catch(e){return json(res,500,{error:e.message||'Cleanup failed'})}
};
