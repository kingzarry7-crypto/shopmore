const { json, requireUser, supa, isConfiguredAdmin } = require('./_supabase');

module.exports = async function handler(req, res) {
  // Authenticate before revealing which methods this protected endpoint supports.
  const session = await requireUser(req, res);
  if (!session) return;
  if (req.method !== 'DELETE') return json(res, 405, { error: 'Method not allowed' });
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

    const seller = await supa('/rest/v1/seller_accounts?user_id=eq.' + encodeURIComponent(userId) + '&select=user_id&limit=1', {}, true);
    if (!seller.ok) throw new Error('Could not verify seller account data. Please try again.');
    if ((await seller.json()).length) return json(res, 409, { error: 'This account has an active seller profile or seller records. Please contact ShopMore support to close the seller account and protect its listings and commission history.' });

    // Collect storage paths now, but delete them only after the database transaction succeeds.
    const storageCleanup = [];
    try {
      const listed = await supa('/storage/v1/object/list/profile-avatars', {
        method: 'POST', body: JSON.stringify({ prefix: userId, limit: 100 })
      }, true);
      if (listed.ok) {
        const objects = await listed.json();
        const names = (objects || []).map(item => userId + '/' + item.name);
        if (names.length) storageCleanup.push({ bucket: 'profile-avatars', prefixes: names });
      }
    } catch (storageError) { console.warn('ShopMore account avatar listing failed:', storageError); }

    // Collect customer-owned support conversation attachments as well.
    try {
      const conversations = await supa('/rest/v1/support_conversations?user_id=eq.' + encodeURIComponent(userId) + '&select=id', {}, true);
      if (conversations.ok) {
        for (const conversation of await conversations.json()) {
          const listed = await supa('/storage/v1/object/list/support-attachments', {
            method: 'POST', body: JSON.stringify({ prefix: conversation.id, limit: 100 })
          }, true);
          if (listed.ok) {
            const names = (await listed.json()).map(item => conversation.id + '/' + item.name);
            if (names.length) storageCleanup.push({ bucket: 'support-attachments', prefixes: names });
          }
        }
      }
    } catch (attachmentError) { console.warn('ShopMore support attachment listing failed:', attachmentError); }

    // One database transaction anonymises retained records and deletes the auth identity.
    const removed = await supa('/rest/v1/rpc/delete_shopmore_customer_account', {
      method: 'POST', body: JSON.stringify({ p_user_id: userId })
    }, true);
    if (!removed.ok) {
      const detail = await removed.text().catch(() => '');
      if (detail.includes('OPEN_ORDERS')) return json(res, 409, { error: 'Your account cannot be deleted while an order is pending, processing or being delivered. Please contact ShopMore support after the order is completed or cancelled.' });
      if (detail.includes('SELLER_ACCOUNT_REQUIRES_SUPPORT')) return json(res, 409, { error: 'Please contact ShopMore support to close your seller account and protect its listings and commission history.' });
      throw new Error('Could not safely delete your account. ' + (detail || 'Please contact ShopMore support.'));
    }
    for (const cleanup of storageCleanup) {
      try {
        const removedObjects = await supa('/storage/v1/object/' + cleanup.bucket, {
          method: 'DELETE', body: JSON.stringify({ prefixes: cleanup.prefixes })
        }, true);
        if (!removedObjects.ok) console.warn('ShopMore account storage cleanup failed for bucket:', cleanup.bucket);
      } catch (storageError) { console.warn('ShopMore account storage cleanup failed:', storageError); }
    }
    return json(res, 200, { ok: true, message: 'ShopMore account deleted.' });
  } catch (error) {
    return json(res, 500, { error: error.message || 'Account deletion failed.' });
  }
};
