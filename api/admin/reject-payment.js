const { json, requireAdmin, supa } = require('../_supabase');

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

module.exports = async function (req, res) {
  const admin = await requireAdmin(req, res);
  if (!admin) return;
  if (req.method !== 'POST') return json(res, 405, { error: 'Method not allowed' });

  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
    const orderId = String(body.orderId || '');
    const reason = String(body.reason || '').trim();

    if (!UUID.test(orderId)) return json(res, 400, { error: 'A valid order ID is required' });
    if (!reason || reason.length > 1000) {
      return json(res, 400, { error: 'Enter a cancellation reason between 1 and 1,000 characters' });
    }

    const orderLookup = await supa('/rest/v1/orders?id=eq.' + encodeURIComponent(orderId) + '&select=id,payment_method,payment_provider,payment_status,status', {}, true);
    if (!orderLookup.ok) throw new Error('Could not confirm the order payment type');
    const matchingOrders = await orderLookup.json();
    const order = matchingOrders[0];
    if (!order) return json(res, 404, { error: 'Order not found' });
    if (order.payment_method !== 'opay' || !['opay', 'palmpay'].includes(String(order.payment_provider || '').toLowerCase())) {
      return json(res, 409, { error: 'Only pending manual OPay or PalmPay transfers can be rejected here. For card payments, use the refund process after confirming the refund was sent.' });
    }
    if (order.payment_status !== 'pending' || !['pending', 'processing'].includes(String(order.status || 'pending'))) {
      return json(res, 409, { error: 'This order is no longer awaiting manual transfer verification.' });
    }

    const result = await supa('/rest/v1/rpc/reject_manual_transfer_payment', {
      method: 'POST',
      headers: { Prefer: 'return=representation' },
      body: JSON.stringify({
        p_order_id: orderId,
        p_rejected_by: admin.user.id,
        p_rejected_by_email: String(admin.user.email || '').toLowerCase(),
        p_reason: reason
      })
    }, true);

    if (!result.ok) {
      const detail = await result.text();
      return json(res, 409, { error: detail.slice(0, 300) || 'Payment rejection failed' });
    }
    return json(res, 200, { result: await result.json() });
  } catch (error) {
    return json(res, 400, { error: error.message || 'Payment rejection failed' });
  }
};
