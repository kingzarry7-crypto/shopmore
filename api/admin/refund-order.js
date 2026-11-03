const { json, requireAdmin, supa } = require('../_supabase');

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

module.exports = async function (req, res) {
  const admin = await requireAdmin(req, res);
  if (!admin) return;
  if (req.method !== 'POST') return json(res, 405, { error: 'Method not allowed' });

  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
    const orderId = String(body.orderId || '');
    const amount = Number(body.amount);
    const currency = String(body.currency || '').trim().toUpperCase();
    const externalReference = String(body.externalReference || '').trim();
    const reason = String(body.reason || '').trim();

    if (!UUID.test(orderId)) return json(res, 400, { error: 'A valid order ID is required' });
    if (!Number.isFinite(amount) || amount <= 0 || Math.round(amount * 100) !== amount * 100) {
      return json(res, 400, { error: 'Refund amount must be a positive amount with no more than two decimal places' });
    }
    if (currency !== 'NGN') return json(res, 400, { error: 'Manual refunds currently support NGN only' });
    if (externalReference.length < 3 || externalReference.length > 120) {
      return json(res, 400, { error: 'Enter the external bank or wallet refund reference' });
    }
    if (!reason || reason.length > 1000) return json(res, 400, { error: 'A refund reason between 1 and 1,000 characters is required' });
    if (body.refundSent !== true) return json(res, 400, { error: 'Confirm that the refund has already been sent before recording it' });

    const result = await supa('/rest/v1/rpc/record_manual_refund', {
      method: 'POST',
      headers: { Prefer: 'return=representation' },
      body: JSON.stringify({
        p_order_id: orderId,
        p_refunded_by: admin.user.id,
        p_amount: amount,
        p_currency: currency,
        p_external_reference: externalReference,
        p_reason: reason,
        p_refund_sent: true
      })
    }, true);

    if (!result.ok) return json(res, 409, { error: (await result.text()).slice(0, 300) || 'Refund could not be recorded' });
    return json(res, 200, { result: await result.json() });
  } catch (error) {
    return json(res, 400, { error: error.message || 'Refund recording failed' });
  }
};
