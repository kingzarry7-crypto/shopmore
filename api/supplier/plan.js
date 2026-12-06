const { json, requireUser, supa } = require('../_supabase');

module.exports = async function(req, res) {
  const session = await requireUser(req, res);
  if (!session) return;
  if (req.method !== 'POST') return json(res, 405, { error: 'Method not allowed' });

  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
    const planId = String(body.planId || '').trim();
    if (!/^[a-z0-9_-]{3,40}$/i.test(planId)) return json(res, 400, { error: 'Choose an available supplier plan' });
    const response = await supa('/rest/v1/rpc/select_supplier_subscription_plan', {
      method: 'POST',
      headers: { Prefer: 'return=representation' },
      body: JSON.stringify({ p_user_id: session.user.id, p_plan_id: planId })
    }, true);
    if (!response.ok) {
      const detail = (await response.text()).slice(0, 300);
      const status = /contact ShopMore support|submit a supplier application/i.test(detail) ? 409 : 400;
      return json(res, status, { error: detail || 'Could not select supplier plan' });
    }
    return json(res, 200, {
      result: await response.json(),
      payment_enabled: false,
      message: 'Plan selection saved. No payment has been taken.'
    });
  } catch (error) {
    return json(res, 400, { error: error.message || 'Could not select supplier plan' });
  }
};
