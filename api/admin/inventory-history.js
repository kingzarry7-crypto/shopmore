const { json, requireAdmin, supa } = require('../_supabase');

module.exports = async function (req, res) {
  const admin = await requireAdmin(req, res);
  if (!admin) return;
  if (req.method !== 'GET') return json(res, 405, { error: 'Method not allowed' });

  const productId = String(req.query?.productId || '').trim();
  if (!productId || productId.length > 160) return json(res, 400, { error: 'A valid product ID is required' });

  try {
    const response = await supa(
      '/rest/v1/inventory_adjustments?product_id=eq.' + encodeURIComponent(productId) +
      '&select=id,previous_stock,quantity_delta,new_stock,previous_low_stock_threshold,new_low_stock_threshold,reason,adjusted_by_email,created_at&order=created_at.desc&limit=25',
      {},
      true
    );
    if (!response.ok) throw new Error((await response.text()).slice(0, 300) || 'Inventory history unavailable');
    return json(res, 200, { adjustments: await response.json() });
  } catch (error) {
    return json(res, 500, { error: error.message || 'Inventory history unavailable' });
  }
};
