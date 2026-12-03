const { json, supa } = require('./_supabase');

module.exports = async function (req, res) {
  if (req.method !== 'GET') return json(res, 405, { error: 'Method not allowed' });
  try {
    const now = new Date().toISOString();
    const response = await supa('/rest/v1/homepage_hero_banners?select=id,eyebrow,title,description,button_label,button_url,image_url,mobile_image_url,badge_text,sort_order&active=eq.true&or=(starts_at.is.null,starts_at.lte.' + encodeURIComponent(now) + ')&or=(ends_at.is.null,ends_at.gt.' + encodeURIComponent(now) + ')&order=sort_order.asc,created_at.asc', {}, true);
    if (!response.ok) throw new Error('Hero banners unavailable');
    return json(res, 200, { banners: await response.json() });
  } catch (_) {
    return json(res, 503, { error: 'Homepage promotions are temporarily unavailable' });
  }
};
