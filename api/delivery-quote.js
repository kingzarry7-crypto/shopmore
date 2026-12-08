const { json, supa } = require('./_supabase');

module.exports = async function (req, res) {
  if (req.method !== 'POST') return json(res, 405, { error: 'Method not allowed' });
  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
    const rawItems = Array.isArray(body.items) ? body.items : [];
    if (!rawItems.length || rawItems.length > 50) {
      return json(res, 400, { error: 'Add between 1 and 50 products to calculate delivery' });
    }
    const productIds = Array.from(new Set(rawItems.map(item =>
      String(item && (item.product_id || item.id) || '').trim()
    ).filter(id => id && id.length <= 150)));
    if (!productIds.length) return json(res, 400, { error: 'Delivery quote products are invalid' });

    const city = String(body.city || '').trim().slice(0, 100);
    const state = String(body.state || '').trim().slice(0, 100);
    const subtotal = Number(body.subtotal);
    if (!city || !state) return json(res, 400, { error: 'Enter your delivery city and state' });
    if (!Number.isFinite(subtotal) || subtotal < 0 || subtotal > 1000000000) {
      return json(res, 400, { error: 'Product subtotal is invalid' });
    }

    // The database quote function uses the live product origin, configured
    // city rate, per-product delivery fee, and free-shipping threshold.
    const response = await supa('/rest/v1/rpc/calculate_shopmore_delivery_quote', {
      method: 'POST',
      body: JSON.stringify({
        p_items: productIds.map(product_id => ({ product_id })),
        p_city: city,
        p_state: state,
        p_subtotal: subtotal
      })
    }, true);
    if (!response.ok) {
      const detail = await response.text();
      throw new Error('Delivery quote could not be calculated (' + response.status + '): ' + detail.slice(0, 180));
    }
    const quote = await response.json();
    if (!quote || !Number.isFinite(Number(quote.delivery_fee)) || Number(quote.delivery_fee) < 0) {
      throw new Error('Delivery quote returned an invalid amount');
    }
    return json(res, 200, { quote });
  } catch (error) {
    return json(res, 400, { error: error.message || 'Delivery quote unavailable' });
  }
};
