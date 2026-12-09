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
      const reviews = await r.json();
      return json(res, 200, {
        reviews: reviews.map(review => ({
          ...review,
          // Only an explicit database boolean can earn the verified-purchase badge.
          verified_purchase: review.verified_purchase === true ? true : false
        }))
      });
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


    // Mark the badge only when this customer has a paid, non-cancelled
    // order containing this exact product. Fail closed if verification lookup fails.
    const purchaseCheck = await supa(
      '/rest/v1/order_items?product_id=eq.' + encodeURIComponent(productId) +
      '&select=order_id,orders!inner(id,user_id,payment_status,delivery_status)' +
      '&orders.user_id=eq.' + encodeURIComponent(session.user.id) +
      '&orders.payment_status=eq.paid&orders.or=(delivery_status.eq.delivered,status.eq.delivered)&limit=1',
      {},
      true
    );
    let verifiedPurchase = false;
    if (purchaseCheck.ok) {
      const purchases = await purchaseCheck.json();
      verifiedPurchase = Array.isArray(purchases) && purchases.length > 0;
    }

    const insert = await supa('/rest/v1/product_reviews', {
      method: 'POST',
      headers: { Prefer: 'return=representation' },
      body: JSON.stringify({
        product_id: productId,
        user_id: session.user.id,
        rating,
        title: title.slice(0, 100),
        body: reviewBody.slice(0, 1200),
        verified_purchase: verifiedPurchase,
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
