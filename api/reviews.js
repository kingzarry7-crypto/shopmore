const { json, supa, requireUser, SUPABASE_URL } = require('./_supabase');

function parseBody(req) {
  return typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
}

module.exports = async function handler(req, res) {
  try {
    if (req.method === 'GET') {
      const productId = String(req.query?.productId || '').trim();
      if (!productId || productId.length > 100) return json(res, 400, { error: 'A valid product is required' });
      const r = await supa('/rest/v1/product_reviews?product_id=eq.' + encodeURIComponent(productId) + '&status=eq.approved&select=id,product_id,rating,title,body,verified_purchase,photos,helpful_count,created_at,user_id&order=created_at.desc&limit=50', {}, true);
      if (!r.ok) throw new Error('Could not load product reviews');
      const reviews = await r.json();
      const userIds = [...new Set(reviews.map(review => review.user_id).filter(Boolean))];
      let profiles = [];
      if (userIds.length) {
        const profileResponse = await supa('/rest/v1/profiles?id=in.(' + userIds.map(encodeURIComponent).join(',') + ')&select=id,full_name,avatar_url', {}, true);
        if (profileResponse.ok) profiles = await profileResponse.json();
      }
      const profileById = new Map(profiles.map(profile => [profile.id, profile]));
      return json(res, 200, {
        reviews: reviews.map(review => {
          const customer = profileById.get(review.user_id) || {};
          return {
            id: review.id,
            rating: review.rating,
            title: review.title,
            body: review.body,
            verified_purchase: review.verified_purchase === true ? true : false,
            photos: Array.isArray(review.photos) ? review.photos.slice(0, 3) : [],
            helpful_count: Math.max(0, Number(review.helpful_count) || 0),
            created_at: review.created_at,
            customer: {
              name: String(customer.full_name || '').trim() || 'ShopMore customer',
              avatar_url: customer.avatar_url || ''
            }
          };
        })
      });
    }

    const session = await requireUser(req, res);
    if (!session) return;
    const body = parseBody(req);

    if (req.method === 'POST' && body.action === 'helpful') {
      const reviewId = String(body.reviewId || '').trim();
      if (!/^[0-9a-f-]{36}$/i.test(reviewId)) return json(res, 400, { error: 'Choose a valid review' });
      const reviewCheck = await supa('/rest/v1/product_reviews?id=eq.' + encodeURIComponent(reviewId) + '&status=eq.approved&select=id&limit=1', {}, true);
      if (!reviewCheck.ok || !(await reviewCheck.json()).length) return json(res, 404, { error: 'Review not found' });
      const vote = await supa('/rest/v1/product_review_helpful_votes?on_conflict=review_id,user_id', {
        method: 'POST',
        headers: { Prefer: 'resolution=ignore-duplicates,return=minimal' },
        body: JSON.stringify({ review_id: reviewId, user_id: session.user.id })
      }, true);
      if (!vote.ok) throw new Error('Could not record your helpful vote');
      const count = await supa('/rest/v1/product_reviews?id=eq.' + encodeURIComponent(reviewId) + '&select=helpful_count', {}, true);
      if (!count.ok) throw new Error('Could not refresh helpful count');
      const rows = await count.json();
      return json(res, 200, { helpful_count: Math.max(0, Number(rows[0]?.helpful_count) || 0) });
    }

    if (req.method === 'PATCH' && body.action === 'photos') {
      const reviewId = String(body.reviewId || '').trim();
      const photos = Array.isArray(body.photos) ? body.photos : [];
      if (!/^[0-9a-f-]{36}$/i.test(reviewId) || photos.length > 3) return json(res, 400, { error: 'Invalid review photos' });
      const prefix = SUPABASE_URL + '/storage/v1/object/public/review-photos/' + session.user.id + '/' + reviewId + '/';
      const valid = photos.every(url => typeof url === 'string' && url.startsWith(prefix) && /^https:\/\/[^/]+\/storage\/v1\/object\/public\/review-photos\/[0-9a-f-]{36}\/[0-9a-f-]{36}\/[A-Za-z0-9._-]+(?:\?v=\d+)?$/i.test(url));
      if (!valid) return json(res, 400, { error: 'One or more review photo URLs are invalid' });
      const update = await supa('/rest/v1/product_reviews?id=eq.' + encodeURIComponent(reviewId) + '&user_id=eq.' + encodeURIComponent(session.user.id) + '&status=eq.pending', {
        method: 'PATCH',
        headers: { Prefer: 'return=representation' },
        body: JSON.stringify({ photos })
      }, true);
      if (!update.ok) throw new Error('Could not attach photos to your review');
      if (!(await update.json()).length) return json(res, 404, { error: 'Pending review not found' });
      return json(res, 200, { photos });
    }

    if (req.method !== 'POST') return json(res, 405, { error: 'Method not allowed' });
    const productId = String(body.productId || '').trim();
    const rating = Number(body.rating);
    const title = String(body.title || '').trim();
    const reviewBody = String(body.body || '').trim();
    if (!productId || productId.length > 100) return json(res, 400, { error: 'Choose a valid product' });
    if (!Number.isInteger(rating) || rating < 1 || rating > 5) return json(res, 400, { error: 'Choose a rating from 1 to 5 stars' });
    if (title.length < 3 || title.length > 100) return json(res, 400, { error: 'Review title must be 3–100 characters' });
    if (reviewBody.length < 10 || reviewBody.length > 1200) return json(res, 400, { error: 'Review must be 10–1,200 characters' });

    const purchaseCheck = await supa(
      '/rest/v1/order_items?product_id=eq.' + encodeURIComponent(productId) +
      '&select=order_id,orders!inner(id,user_id,payment_status,delivery_status)' +
      '&orders.user_id=eq.' + encodeURIComponent(session.user.id) +
      '&orders.payment_status=eq.paid&orders.or=(delivery_status.eq.delivered,status.eq.delivered)&limit=1',
      {}, true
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
