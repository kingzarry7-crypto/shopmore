const { json, supa } = require('../_supabase');

module.exports = async function(req, res) {
  if (req.method !== 'GET') return json(res, 405, { error: 'Method not allowed' });
  try {
    const response = await supa(
      '/rest/v1/supplier_subscription_plans?select=id,name,description,monthly_fee,commission_rate,billing_interval,requires_sales_contact,features,sort_order&active=eq.true&order=sort_order.asc',
      {},
      true
    );
    if (!response.ok) throw new Error('Supplier plans are temporarily unavailable');
    return json(res, 200, { plans: await response.json(), payment_enabled: false });
  } catch (error) {
    return json(res, 503, { error: error.message || 'Could not load supplier plans' });
  }
};
