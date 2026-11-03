const { json, supa, requireAdmin } = require('../_supabase');

module.exports = async function handler(req, res) {
  const admin = await requireAdmin(req, res);
  if (!admin) return;
  try {
    if (req.method === 'GET') {
      const r = await supa('/rest/v1/product_reviews?select=id,product_id,user_id,rating,title,body,verified_purchase,status,created_at,products(title)&order=created_at.desc&limit=200', {}, true);
      if (!r.ok) throw new Error('Could not load reviews');
      return json(res, 200, { reviews: await r.json() });
    }
    if (req.method === 'PATCH') {
      const body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
      const id = String(body.id || '').trim();
      const status = String(body.status || '').trim();
      if (!id || !['approved', 'rejected'].includes(status)) return json(res, 400, { error: 'Choose a review and approve or reject it' });
      const r = await supa('/rest/v1/product_reviews?id=eq.' + encodeURIComponent(id) + '&status=eq.pending', {
        method: 'PATCH',
        headers: { Prefer: 'return=representation' },
        body: JSON.stringify({ status, updated_at: new Date().toISOString() })
      }, true);
      if (!r.ok) throw new Error('Could not update review moderation status');
      const rows = await r.json();
      if (!rows.length) return json(res, 409, { error: 'This review is no longer pending' });
      return json(res, 200, { review: rows[0] });
    }
    return json(res, 405, { error: 'Method not allowed' });
  } catch (error) {
    return json(res, 400, { error: error.message || 'Review moderation failed' });
  }
};
