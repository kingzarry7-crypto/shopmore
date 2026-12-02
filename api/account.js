const { json, requireUser, supa, isConfiguredAdmin } = require('./_supabase');

module.exports = async function handler(req, res) {
  if (req.method !== 'DELETE') return json(res, 405, { error: 'Method not allowed' });
  const session = await requireUser(req, res);
  if (!session) return;
  const userId = session.user.id;
  if (isConfiguredAdmin(session.user.email)) return json(res, 403, { error: 'The configured ShopMore owner account cannot be deleted from the customer dashboard.' });
  let body = {};
  try { body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {}); }
  catch { return json(res, 400, { error: 'Invalid confirmation.' }); }
  if (body.confirmation !== 'DELETE') return json(res, 400, { error: 'Type DELETE to confirm account deletion.' });

  try {
    const active = await supa('/rest/v1/orders?user_id=eq.' + encodeURIComponent(userId) + '&status=in.(pending,processing,shipped)&select=id,status&limit=1', {}, true);
    if (!active.ok) throw new Error('Could not verify your open orders. Please try again.');
    const openOrders = await active.json();
    if (openOrders.length) return json(res, 409, { error: 'Your account cannot be deleted while an order is pending, processing or being delivered. Please contact ShopMore support after the order is completed or cancelled.' });

    // Preserve completed order and payment records while removing customer-identifying fields.
    const anonymized = await supa('/rest/v1/orders?user_id=eq.' + encodeURIComponent(userId), {
      method: 'PATCH', headers: { Prefer: 'return=minimal' },
      body: JSON.stringify({
        user_id: null, first_name: 'Deleted', last_name: 'Customer',
        phone: '', email: 'deleted@account.invalid', address: '[deleted]',
        city: '[deleted]', state: '[deleted]'
      })
    }, true);
    if (!anonymized.ok) throw new Error('Could not safely anonymise your order history. Your account has not been deleted.');

    const redemptions = await supa('/rest/v1/discount_redemptions?user_id=eq.' + encodeURIComponent(userId), {
      method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ user_id: null })
    }, true);
    if (!redemptions.ok) throw new Error('Could not safely detach your coupon history. Your account has not been deleted.');

    // Avatar cleanup is best-effort; auth/profile deletion must not be blocked by a stale photo.
    try {
      const listed = await supa('/storage/v1/object/list/profile-avatars', {
        method: 'POST', body: JSON.stringify({ prefix: userId, limit: 100 })
      }, true);
      if (listed.ok) {
        const objects = await listed.json();
        const names = (objects || []).map(item => userId + '/' + item.name);
        if (names.length) await supa('/storage/v1/object/profile-avatars', {
          method: 'DELETE', body: JSON.stringify({ prefixes: names })
        }, true);
      }
    } catch (storageError) { console.warn('ShopMore account avatar cleanup failed:', storageError); }

    const removed = await supa('/auth/v1/admin/users/' + encodeURIComponent(userId), { method: 'DELETE' }, true);
    if (!removed.ok) throw new Error('Supabase could not delete the account. Please contact ShopMore support; your historical order records have been anonymised.');
    return json(res, 200, { ok: true, message: 'ShopMore account deleted.' });
  } catch (error) {
    return json(res, 500, { error: error.message || 'Account deletion failed.' });
  }
};
