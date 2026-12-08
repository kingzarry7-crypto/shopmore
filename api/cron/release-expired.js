const crypto = require('crypto');
const { json } = require('../_supabase');
function timingSafeStringEqual(a, b) {
  const left = Buffer.from(String(a), 'utf8');
  const right = Buffer.from(String(b), 'utf8');
  return left.length === right.length && crypto.timingSafeEqual(left, right);
}
const { cleanupExpiredOrders } = require('../_cleanup');
const { supa } = require('../_supabase');
const { notifyUsers } = require('../_push');

module.exports = async function (req, res) {
  const secret = String(process.env.CRON_SECRET || '');
  if (!secret) return json(res, 503, { error: 'Scheduled cleanup is not configured' });
  if (!timingSafeStringEqual(req.headers && req.headers.authorization || '', 'Bearer ' + secret)) {
    return json(res, 401, { error: 'Unauthorized' });
  }
  if (req.method !== 'GET' && req.method !== 'POST') {
    return json(res, 405, { error: 'Method not allowed' });
  }
  try {
    const result = await cleanupExpiredOrders();
    const trialResponse = await supa('/rest/v1/rpc/expire_supplier_trials', {
      method: 'POST',
      headers: { Prefer: 'return=representation' },
      body: '{}'
    }, true);
    if (!trialResponse.ok) {
      const detail = (await trialResponse.text()).slice(0, 250);
      throw new Error(detail || 'Supplier trial expiry could not be processed');
    }
    const trialPayload = await trialResponse.json();
    const trials = Array.isArray(trialPayload) ? trialPayload[0] || {} : trialPayload;
    const expiredIds = Array.isArray(trials.expired_seller_ids) ? trials.expired_seller_ids : [];
    if (expiredIds.length) {
      try {
        await notifyUsers(expiredIds, {
          title: 'Your ShopMore free trial has ended',
          body: 'Your supplier workspace is locked and your products are unpublished. Update your subscription to restore access.',
          tag: 'shopmore-supplier-trial-expired',
          url: '/seller-dashboard.html'
        });
      } catch (notificationError) {
        console.warn('Supplier trial expiry notification failed:', notificationError.message);
      }
    }
    return json(res, 200, {
      ok: true,
      released: result.released,
      scanned: result.scanned,
      supplier_trials: { expired_suppliers: trials.expired_suppliers || 0, products_unpublished: trials.products_unpublished || 0 }
    });
  } catch (error) {
    return json(res, 500, { error: error.message || 'Cleanup failed' });
  }
};
