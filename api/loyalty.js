const { json, requireUser, supa } = require('./_supabase');

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
function bodyOf(req) {
  if (typeof req.body === 'string') return JSON.parse(req.body || '{}');
  return req.body || {};
}

module.exports = async function handler(req, res) {
  const session = await requireUser(req, res);
  if (!session) return;
  const userId = session.user.id;
  try {
    if (req.method === 'GET') {
      const [summaryResponse, ledgerResponse, redemptionResponse, productResponse] = await Promise.all([
        supa('/rest/v1/rpc/shopmore_loyalty_summary', {
          method: 'POST', body: JSON.stringify({ p_user_id: userId })
        }, true),
        supa('/rest/v1/shopmore_points_ledger?select=id,points_delta,source_type,description,created_at&user_id=eq.' + encodeURIComponent(userId) + '&order=created_at.desc&limit=100', {}, true),
        supa('/rest/v1/shopmore_point_redemptions?select=id,product_title,product_image_url,points_spent,status,tracking_reference,recipient_name,phone,delivery_address,city,state,created_at,updated_at&user_id=eq.' + encodeURIComponent(userId) + '&order=created_at.desc&limit=100', {}, true),
        supa('/rest/v1/rpc/shopmore_points_mall_catalog', { method: 'POST', body: '{}' }, true)
      ]);
      for (const response of [summaryResponse, ledgerResponse, redemptionResponse, productResponse]) {
        if (!response.ok) throw new Error('ShopMore rewards are temporarily unavailable. Please try again.');
      }
      const summary = await summaryResponse.json();
      const ledger = await ledgerResponse.json();
      const redemptions = await redemptionResponse.json();
      const products = await productResponse.json();
      const rewards = (Array.isArray(products) ? products : [])
        .map(product => ({
          id: product.id,
          title: product.title,
          category: product.category,
          price: Number(product.price) || 0,
          pointsCost: Math.ceil(Number(product.price) || 0),
          stock: Number(product.stock) || 0,
          imageUrl: product.image_url || (Array.isArray(product.images) ? product.images[0] : '') || ''
        }));
      return json(res, 200, { summary, ledger, redemptions, rewards });
    }

    if (req.method !== 'POST') return json(res, 405, { error: 'Method not allowed' });
    const body = bodyOf(req);
    if (body.action === 'checkin') {
      const result = await supa('/rest/v1/rpc/shopmore_daily_checkin', {
        method: 'POST', body: JSON.stringify({ p_user_id: userId })
      }, true);
      if (!result.ok) throw new Error('Your check-in could not be recorded. Please try again.');
      return json(res, 200, await result.json());
    }
    if (body.action === 'redeem') {
      const productId = String(body.productId || '').trim();
      const addressId = String(body.addressId || '').trim();
      if (!productId || productId.length > 100 || !UUID_RE.test(addressId)) {
        return json(res, 400, { error: 'Choose a reward and a saved delivery address.' });
      }
      const result = await supa('/rest/v1/rpc/shopmore_redeem_product', {
        method: 'POST', body: JSON.stringify({
          p_user_id: userId, p_product_id: productId, p_address_id: addressId
        })
      }, true);
      if (!result.ok) {
        const detail = await result.text();
        let message = 'Your reward could not be redeemed. Please try again.';
        try { message = JSON.parse(detail).message || message; } catch {}
        return json(res, 400, { error: message });
      }
      return json(res, 201, { redemption: await result.json() });
    }
    return json(res, 400, { error: 'Choose a valid rewards action.' });
  } catch (error) {
    return json(res, 500, { error: error.message || 'ShopMore rewards are unavailable.' });
  }
};
