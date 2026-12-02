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
    const active = await supa('/rest/v1/orders?user_id=eq.' + encodeURIComponent(userId) + '&status=in.(pending,paid,processing,shipped)&select=id,status&limit=1', {}, true);
    if (!active.ok) throw new Error('Could not verify your open orders. Please try again.');
    const openOrders = await active.json();
    if (openOrders.length) return json(res, 409, { error: 'Your account cannot be deleted while an order is pending, processing or being delivered. Please contact ShopMore support after the order is completed or cancelled.' });

    // Remove the profile photo first; storage cleanup is best-effort.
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

    // One database transaction anonymises retained records and deletes the auth identity.
    const removed = await supa('/rest/v1/rpc/delete_shopmore_customer_account', {
      method: 'POST', body: JSON.stringify({ p_user_id: userId })
    }, true);
    if (!removed.ok) {
      const detail = await removed.text().catch(() => '');
      if (detail.includes('OPEN_ORDERS')) return json(res, 409, { error: 'Your account cannot be deleted while an order is pending, processing or being delivered. Please contact ShopMore support after the order is completed or cancelled.' });
      throw new Error('Could not safely delete your account. ' + (detail || 'Please contact ShopMore support.'));
    }
    return json(res, 200, { ok: true, message: 'ShopMore account deleted.' });
  } catch (error) {
    return json(res, 500, { error: error.message || 'Account deletion failed.' });
  }
};
