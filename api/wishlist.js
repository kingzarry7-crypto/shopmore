const { json, requireUser, supa } = require('./_supabase');
function bodyOf(req) { if (typeof req.body === 'string') return JSON.parse(req.body || '{}'); return req.body || {}; }
function cleanId(value) { return String(value == null ? '' : value).trim().slice(0, 120); }
module.exports = async function handler(req, res) {
 const session=await requireUser(req,res);if(!session)return;const userId=session.user.id;
 try {
  if(req.method==='GET'){const r=await supa('/rest/v1/saved_items?select=product_id,created_at&user_id=eq.'+encodeURIComponent(userId)+'&order=created_at.desc',{},true);if(!r.ok)throw new Error('Could not load saved items.');return json(res,200,{items:await r.json()})}
  if(req.method==='POST'){const body=bodyOf(req),raw=Array.isArray(body.product_ids)?body.product_ids:[body.product_id],ids=Array.from(new Set(raw.map(cleanId).filter(Boolean))).slice(0,100);if(!ids.length)return json(res,400,{error:'Choose at least one product to save.'});const valid=await supa('/rest/v1/products?select=id&active=eq.true&id=in.('+ids.map(encodeURIComponent).join(',')+')',{},true);if(!valid.ok)throw new Error('Could not verify saved products.');const validIds=(await valid.json()).map(row=>String(row.id));if(validIds.length!==ids.length)return json(res,400,{error:'One or more products are no longer available.'});const saved=await supa('/rest/v1/saved_items?on_conflict=user_id,product_id',{method:'POST',headers:{Prefer:'resolution=merge-duplicates,return=representation'},body:JSON.stringify(validIds.map(product_id=>({user_id:userId,product_id})))},true);if(!saved.ok)throw new Error('Could not save your items.');return json(res,200,{items:await saved.json()})}
  if(req.method==='DELETE'){const id=cleanId(req.query&&req.query.product_id);if(!id)return json(res,400,{error:'Product ID is required.'});const r=await supa('/rest/v1/saved_items?user_id=eq.'+encodeURIComponent(userId)+'&product_id=eq.'+encodeURIComponent(id),{method:'DELETE'},true);if(!r.ok)throw new Error('Could not remove the saved item.');return json(res,200,{success:true})}
  return json(res,405,{error:'Method not allowed'});
 }catch(error){return json(res,400,{error:error.message||'Saved items request failed'})}
};
