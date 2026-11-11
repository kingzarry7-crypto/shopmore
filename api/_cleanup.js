const { supa } = require('./_supabase');

async function cleanupExpiredOrders() {
  const legacyMinutes = Math.max(1, Number(process.env.PAYMENT_EXPIRE_MINUTES || process.env.OPAY_EXPIRE_MINUTES || 30));
  const legacyCutoff = new Date(Date.now() - legacyMinutes * 60 * 1000).toISOString();
  const now = new Date().toISOString();
  const filters = '(or(payment_provider.in.(opay,palmpay,flutterwave),and(payment_provider.is.null,payment_method.eq.opay)),or(payment_expires_at.lt.' + now + ',and(payment_expires_at.is.null,created_at.lt.' + legacyCutoff + ')))';

  const response = await supa(
    '/rest/v1/orders?status=eq.pending&payment_status=eq.pending&stock_reserved=eq.true&and=' + encodeURIComponent(filters) + '&select=id&limit=50',
    {},
    true
  );
  if (!response.ok) throw new Error('Could not load expired orders');

  const orders = await response.json();
  let released = 0;
  let failed = 0;

  for (const order of orders) {
    // This database function locks the order row, rechecks its expiry/payment
    // state, releases inventory, and marks it failed/cancelled atomically.
    const result = await supa('/rest/v1/rpc/expire_pending_order_stock', {
      method: 'POST',
      headers: { Prefer: 'return=representation' },
      body: JSON.stringify({
        p_order_id: order.id,
        p_legacy_cutoff: legacyCutoff
      })
    }, true);

    if (!result.ok) {
      failed++;
      continue;
    }

    const didExpire = await result.json().catch(() => false);
    if (didExpire === true) released++;
  }

  return { released, scanned: orders.length, failed };
}

module.exports = { cleanupExpiredOrders };
