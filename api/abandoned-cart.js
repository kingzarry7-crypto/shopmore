const { json, requireUser, supa } = require('./_supabase');

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

module.exports = async function (req, res) {
  const session = await requireUser(req, res);
  if (!session) return;
  if (req.method !== 'PUT') return json(res, 405, { error: 'Method not allowed' });

  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
    const items = Array.isArray(body.items) ? body.items : [];
    if (!items.length || items.length > 50) return json(res, 400, { error: 'Cart must contain between 1 and 50 items' });

    const quantities = new Map();
    for (const item of items) {
      const id = String(item.id || '');
      const qty = Number(item.qty);
      if (!UUID.test(id) || !Number.isInteger(qty) || qty < 1 || qty > 20) throw new Error('Invalid cart item');
      quantities.set(id, (quantities.get(id) || 0) + qty);
    }
    if (quantities.size > 50 || [...quantities.values()].some(qty => qty > 20)) throw new Error('Cart quantity is invalid');

    const ids = [...quantities.keys()];
    const productResponse = await supa('/rest/v1/products?id=in.(' + ids.join(',') + ')&active=eq.true&select=id,title,price', {}, true);
    if (!productResponse.ok) throw new Error('Could not validate cart products');
    const products = await productResponse.json();
    const byId = new Map(products.map(product => [product.id, product]));
    const snapshot = [];
    let subtotal = 0;
    for (const item of items) {
      const id = String(item.id);
      const product = byId.get(id);
      if (!product) throw new Error('A cart product is no longer available');
      const qty = Number(item.qty);
      const price = Number(product.price);
      if (!Number.isFinite(price) || price < 0) throw new Error('A cart product has an invalid price');
      subtotal += price * qty;
      snapshot.push({
        product_id: id,
        title: String(product.title || 'Product').slice(0, 160),
        unit_price: price,
        quantity: qty,
        size: String(item.size || '').slice(0, 40),
        color: String(item.color || '').slice(0, 40)
      });
    }
    const now = new Date().toISOString();
    const response = await supa('/rest/v1/abandoned_carts?on_conflict=user_id', {
      method: 'POST',
      headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
      body: JSON.stringify({
        user_id: session.user.id,
        items: snapshot,
        subtotal: Math.round(subtotal * 100) / 100,
        currency: 'NGN',
        status: 'active',
        checkout_started_at: now,
        last_seen_at: now,
        updated_at: now
      })
    }, true);
    if (!response.ok) throw new Error('Could not save checkout cart');
    return json(res, 200, { saved: true });
  } catch (error) {
    return json(res, 400, { error: error.message || 'Could not save checkout cart' });
  }
};
