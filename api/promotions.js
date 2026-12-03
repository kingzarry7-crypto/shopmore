const { json, supa } = require('./_supabase');

module.exports = async function(req, res) {
  if (req.method !== 'GET') return json(res, 405, { error: 'Method not allowed' });
  try {
    const response = await supa(
      '/rest/v1/promotions?select=id,name,description,discount_type,discount_value,starts_at,ends_at,scope,categories,product_ids,minimum_subtotal,active&active=eq.true&order=priority.desc,created_at.asc&limit=100',
      {},
      true
    );
    if (!response.ok) {
      console.error('[promotions] Supabase returned HTTP', response.status);
      return json(res, 503, { error: 'Promotions are temporarily unavailable. Please try again.' });
    }
    const now = Date.now();
    const rows = await response.json();
    if (!Array.isArray(rows)) {
      console.error('[promotions] Supabase returned an invalid promotion list');
      return json(res, 502, { error: 'The promotion service returned an invalid response.' });
    }
    const promotions = rows.filter(p =>
      p && p.active === true &&
      (!p.starts_at || (Number.isFinite(Date.parse(p.starts_at)) && Date.parse(p.starts_at) <= now)) &&
      (!p.ends_at || (Number.isFinite(Date.parse(p.ends_at)) && Date.parse(p.ends_at) > now))
    );
    return json(res, 200, { promotions });
  } catch (error) {
    console.error('[promotions] Failed to load promotions:', error && error.message ? error.message : String(error));
    return json(res, 503, { error: 'Promotions are temporarily unavailable. Please try again.' });
  }
};
