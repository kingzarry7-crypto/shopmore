const { json, requireAdmin, supa } = require('../_supabase');

module.exports = async function (req, res) {
  const admin = await requireAdmin(req, res);
  if (!admin) return;
  if (req.method !== 'POST') return json(res, 405, { error: 'Method not allowed' });

  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
    const orderId = String(body.orderId || '');
    const amountReceived = Number(body.amountReceived);
    const currency = String(body.currency || '').trim().toUpperCase();

    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(orderId)) {
      return json(res, 400, { error: 'A valid order ID is required' });
    }
    if (!Number.isFinite(amountReceived) || amountReceived <= 0) {
      return json(res, 400, { error: 'Enter the exact amount received in the bank account' });
    }
    if (currency !== 'NGN') {
      return json(res, 400, { error: 'Manual transfer verification currently supports NGN only' });
    }

    const result = await supa('/rest/v1/rpc/verify_manual_transfer_payment', {
      method: 'POST',
      headers: { Prefer: 'return=representation' },
      body: JSON.stringify({
        p_order_id: orderId,
        p_verified_by: admin.user.id,
        p_amount_received: amountReceived,
        p_currency: currency
      })
    }, true);

    if (!result.ok) {
      const detail = await result.text();
      return json(res, 409, { error: detail.slice(0, 300) || 'Payment could not be verified' });
    }
    return json(res, 200, { result: await result.json() });
  } catch (error) {
    return json(res, 400, { error: error.message || 'Payment verification failed' });
  }
};
