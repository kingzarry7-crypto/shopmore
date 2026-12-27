'use strict';
const { json, requireUser, supa } = require('./_supabase');
const { rewriteProductImages } = require('./products');

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function bodyOf(req) {
  if (typeof req.body === 'string') return JSON.parse(req.body || '{}');
  return req.body || {};
}

async function ensureAccount(userId) {
  const created = await supa('/rest/v1/shopmore_loyalty_accounts?on_conflict=user_id', {
    method: 'POST',
    headers: { Prefer: 'resolution=ignore-duplicates,return=minimal' },
    body: JSON.stringify({ user_id: userId })
  }, true);
  if (!created.ok) throw new Error('Your ShopMore points wallet is temporarily unavailable');
}

async function loadWallet(userId) {
  const [accountResponse, ledgerResponse, redemptionResponse, productResponse] = await Promise.all([
    supa('/rest/v1/shopmore_loyalty_accounts?user_id=eq.' + encodeURIComponent(userId) + '&select=available_points,lifetime_points,vip_unlocked_at&limit=1', {}, true),
    supa('/rest/v1/shopmore_loyalty_ledger?user_id=eq.' + encodeURIComponent(userId) + '&select=id,activity_type,points_delta,description,created_at&order=created_at.desc&limit=100', {}, true),
    supa('/rest/v1/shopmore_loyalty_redemptions?user_id=eq.' + encodeURIComponent(userId) + '&select=id,product_id,product_title,product_image_url,points_cost,status,delivery_address,tracking_code,created_at,updated_at,shipped_at,delivered_at,cancelled_at&order=created_at.desc&limit=50', {}, true),
    supa('/rest/v1/products?active=eq.true&stock=gt.0&select=id,slug,title,category,price,image_url,stock&order=updated_at.desc&limit=80', {}, true)
  ]);

  if (!accountResponse.ok || !ledgerResponse.ok || !redemptionResponse.ok || !productResponse.ok) {
    throw new Error('Could not load your ShopMore rewards right now');
  }

  const accounts = await accountResponse.json();
  const ledger = await ledgerResponse.json();
  const redemptions = await redemptionResponse.json();
  const products = await productResponse.json();

  const productIds = products.map(item => String(item.id || '').trim()).filter(Boolean);
  let productsWithOptions = new Set();
  if (productIds.length) {
    const filter = productIds.map(id => '"' + id.replace(/"/g, '') + '"').join(',');
    const variantsResponse = await supa(
      '/rest/v1/product_variants?product_id=in.(' + encodeURIComponent(filter) + ')&active=eq.true&select=product_id&limit=500',
      {},
      true
    );
    if (!variantsResponse.ok) throw new Error('Could not check reward product options');
    productsWithOptions = new Set((await variantsResponse.json()).map(item => String(item.product_id)));
  }

  return {
    account: accounts[0] || { available_points: 0, lifetime_points: 0, vip_unlocked_at: null },
    vipThreshold: 10000,
    ledger: Array.isArray(ledger) ? ledger : [],
    redemptions: Array.isArray(redemptions) ? redemptions : [],
    products: (Array.isArray(products) ? products : [])
      .filter(item => !productsWithOptions.has(String(item.id)))
      .map(item => {
        const safeProduct = rewriteProductImages(item);
        return {
          id: safeProduct.id,
          slug: safeProduct.slug,
          title: safeProduct.title,
          category: safeProduct.category,
          price: Number(safeProduct.price) || 0,
          points_cost: Math.max(1, Math.ceil(Number(safeProduct.price) || 0)),
          image_url: safeProduct.image_url || '',
          stock: Number(safeProduct.stock) || 0
        };
      })
  };
}

module.exports = async function handler(req, res) {
  const session = await requireUser(req, res);
  if (!session) return;

  try {
    await ensureAccount(session.user.id);

    if (req.method === 'GET') {
      return json(res, 200, await loadWallet(session.user.id));
    }

    if (req.method !== 'POST') return json(res, 405, { error: 'Method not allowed' });
    const body = bodyOf(req);
    const action = String(body.action || '');

    if (action === 'checkin') {
      const response = await supa('/rest/v1/rpc/shopmore_daily_checkin', {
        method: 'POST',
        headers: { Prefer: 'return=representation' },
        body: JSON.stringify({ p_user_id: session.user.id })
      }, true);
      if (!response.ok) throw new Error('Your check-in could not be saved. Please try again.');
      const awarded = await response.json();
      return json(res, 200, {
        ok: true,
        awarded: awarded === true,
        points: awarded === true ? 10 : 0,
        message: awarded === true ? 'Daily check-in complete. You earned 10 points.' : 'You have already checked in today.'
      });
    }

    if (action === 'redeem') {
      const productId = String(body.productId || '').trim();
      const addressId = String(body.addressId || '').trim();
      const requestId = String(body.requestId || '').trim();
      if (!productId || productId.length > 120) return json(res, 400, { error: 'Choose a valid reward product' });
      if (!UUID_RE.test(addressId) || !UUID_RE.test(requestId)) {
        return json(res, 400, { error: 'Choose a saved delivery address and try again' });
      }
      const response = await supa('/rest/v1/rpc/redeem_shopmore_points_product', {
        method: 'POST',
        headers: { Prefer: 'return=representation' },
        body: JSON.stringify({
          p_user_id: session.user.id,
          p_product_id: productId,
          p_address_id: addressId,
          p_request_id: requestId
        })
      }, true);
      if (!response.ok) {
        const detail = await response.text().catch(() => '');
        let message = 'This reward could not be redeemed. Please try again.';
        try { message = JSON.parse(detail).message || message; } catch {}
        return json(res, 409, { error: message });
      }
      const redemption = await response.json();
      return json(res, 201, { ok: true, redemption });
    }

    return json(res, 400, { error: 'Choose a valid ShopMore rewards action' });
  } catch (error) {
    return json(res, 503, { error: error.message || 'ShopMore rewards are temporarily unavailable' });
  }
};
