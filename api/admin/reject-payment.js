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
