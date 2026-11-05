const { json, requireUser, supa } = require('./_supabase');
async function getSeller(session) {
  const r = await supa('/rest/v1/seller_accounts?user_id=eq.' + encodeURIComponent(session.user.id) + '&select=*', {}, true);
  if (!r.ok) throw new Error('Could not load seller account');
  return (await r.json())[0] || null;
}
function activeSeller(seller) {
  return !!seller && seller.seller_status === 'active' && seller.subscription_status === 'active' &&
    !!seller.current_period_end && Date.parse(seller.current_period_end) > Date.now();
}
module.exports = { json, requireUser, supa, getSeller, activeSeller };
