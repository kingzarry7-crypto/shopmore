const { json, requireAdmin, supa } = require('../_supabase');

module.exports = async function (req, res) {
  const admin = await requireAdmin(req, res);
  if (!admin) return;
  if (req.method !== 'POST') return json(res, 405, { error: 'Method not allowed' });

  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
    const productId = String(body.productId || '').trim();
    const quantityDelta = Number(body.quantityDelta);
    const reason = String(body.reason || '').trim();
    const hasThreshold = body.lowStockThreshold !== undefined && body.lowStockThreshold !== null && body.lowStockThreshold !== '';
    const threshold = hasThreshold ? Number(body.lowStockThreshold) : null;

    if (!productId || productId.length > 160) return json(res, 400, { error: 'A valid product ID is required' });
    if (!Number.isInteger(quantityDelta) || Math.abs(quantityDelta) > 100000) {
      return json(res, 400, { error: 'Stock change must be a whole number between -100,000 and 100,000' });
    }
    if (hasThreshold && (!Number.isInteger(threshold) || threshold < 0 || threshold > 1000000)) {
      return json(res, 400, { error: 'Low-stock threshold must be a whole number from 0 to 1,000,000' });
    }
    if (quantityDelta === 0 && !hasThreshold) {
      return json(res, 400, { error: 'Enter a stock change or a new low-stock threshold' });
    }
    if (reason.length < 3 || reason.length > 500) {
      return json(res, 400, { error: 'A reason between 3 and 500 characters is required' });
    }

    const response = await supa('/rest/v1/rpc/adjust_product_inventory', {
      method: 'POST',
      headers: { Prefer: 'return=representation' },
      body: JSON.stringify({
        p_product_id: productId,
        p_quantity_delta: quantityDelta,
        p_low_stock_threshold: threshold,
        p_reason: reason,
        p_adjusted_by: admin.user.id,
        p_adjusted_by_email: String(admin.user.email || '').toLowerCase()
      })
    }, true);

    if (!response.ok) {
      const detail = (await response.text()).slice(0, 300);
      throw new Error(detail || 'Inventory adjustment failed');
    }
    return json(res, 200, { result: await response.json() });
  } catch (error) {
    return json(res, 400, { error: error.message || 'Inventory adjustment failed' });
  }
};
