const { json, supa } = require('./_supabase');

module.exports = async function (req, res) {
  if (req.method !== 'GET') return json(res, 405, { error: 'Method not allowed' });
  try {
    const response = await supa('/rest/v1/homepage_hero_banners?select=id,eyebrow,title,description,button_label,button_url,image_url,mobile_image_url,badge_text,sort_order&active=eq.true&order=sort_order.asc,created_at.asc', {}, true);
    if (!response.ok) throw new Error('Hero banners unavailable');
    const now = Date.now();
    const banners = (await response.json()).filter(banner => (!banner.starts_at || Date.parse(banner.starts_at) <= now) && (!banner.ends_at || Date.parse(banner.ends_at) > now));
    return json(res, 200, { banners });
  } catch (_) {
    return json(res, 503, { error: 'Homepage promotions are temporarily unavailable' });
  }
};
