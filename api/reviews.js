const { json, supa, requireUser } = require('./_supabase');

function parseBody(req) {
  return typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
}

module.exports = async function handler(req, res) {
  try {
    if (req.method === 'GET') {
      const productId = String(req.query?.productId || '').trim();
      if (!productId || productId.length > 100) return json(res, 400, { error: 'A valid product is required' });
      const r = await supa('/rest/v1/product_reviews?product_id=eq.' + encodeURIComponent(productId) + '&status=eq.approved&select=id,product_id,rating,title,body,verified_purchase,created_at&order=created_at.desc&limit=50', {}, true);
      if (!r.ok) throw new Error('Could not load product reviews');
      return json(res, 200, { reviews: await r.json() });
    }

    if (req.method !== 'POST') return json(res, 405, { error: 'Method not allowed' });
    const session = await requireUser(req, res);
    if (!session) return;
    const body = parseBody(req);
    const productId = String(body.productId || '').trim();
    const rating = Number(body.rating);
    const title = String(body.title || '').trim();
    const reviewBody = String(body.body || '').trim();
    if (!productId || productId.length > 100) return json(res, 400, { error: 'Choose a valid product' });
    if (!Number.isInteger(rating) || rating < 1 || rating > 5) return json(res, 400, { error: 'Choose a rating from 1 to 5 stars' });
    if (title.length < 3 || title.length > 100) return json(res, 400, { error: 'Review title must be 3–100 characters' });
    if (reviewBody.length < 10 || reviewBody.length > 1200) return json(res, 400, { error: 'Review must be 10–1,200 characters' });

    const items = await supa('/rest/v1/order_items?product_id=eq.' + encodeURIComponent(productId) + '&select=order_id', {}, true);
    if (!items.ok) throw new Error('Could not verify your purchase');
    const orderIds = [...new Set((await items.json()).map(row => row.order_id).filter(Boolean))];
    if (!orderIds.length) return json(res, 403, { error: 'Only customers who received this product can review it' });
    const idFilter = '(' + orderIds.map(id => '"' + String(id).replace(/"/g, '') + '"').join(',') + ')';
    const orders = await supa('/rest/v1/orders?user_id=eq.' + encodeURIComponent(session.user.id) + '&id=in.' + encodeURIComponent(idFilter) + '&status=in.(delivered,completed)&select=id,payment_method,payment_status', {}, true);
    if (!orders.ok) throw new Error('Could not verify your completed order');
    const eligible = (await orders.json()).some(order =>
      order.payment_method === 'cod' || ['paid','succeeded','verified'].includes(String(order.payment_status || '').toLowerCase())
    );
    if (!eligible) return json(res, 403, { error: 'Reviews are available after your order is delivered and payment is confirmed' });

    const insert = await supa('/rest/v1/product_reviews', {
      method: 'POST',
      headers: { Prefer: 'return=representation' },
      body: JSON.stringify({
        product_id: productId,
        user_id: session.user.id,
        rating,
        title: title.slice(0, 100),
        body: reviewBody.slice(0, 1200),
        verified_purchase: true,
        status: 'pending'
      })
    }, true);
    if (!insert.ok) {
      const detail = await insert.text();
      if (insert.status === 409 || /duplicate key|unique constraint/i.test(detail)) return json(res, 409, { error: 'You have already reviewed this product' });
      throw new Error('Could not submit your review');
    }
    return json(res, 201, { review: (await insert.json())[0], message: 'Thanks! Your review is awaiting approval.' });
  } catch (error) {
    return json(res, 400, { error: error.message || 'Review request failed' });
  }
};
