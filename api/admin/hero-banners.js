const { json, requireAdmin, supa } = require('../_supabase');

const FIELDS = ['eyebrow','title','description','button_label','button_url','image_url','mobile_image_url','badge_text','sort_order','active','starts_at','ends_at'];
function clean(body) {
  const out = {};
  for (const key of FIELDS) if (Object.prototype.hasOwnProperty.call(body, key)) out[key] = body[key];
  for (const [key, max] of [['eyebrow',70],['title',140],['description',500],['button_label',40],['badge_text',100]]) {
    if (key in out) out[key] = String(out[key] || '').trim().slice(0, max);
  }
  for (const key of ['button_url','image_url','mobile_image_url']) {
    if (!(key in out)) continue;
    const value = String(out[key] || '').trim();
    if (key === 'image_url' && !value) throw new Error('A desktop banner image is required');
    if (value && !(value.startsWith('/') && !value.startsWith('//')) && !/^https:\/\//i.test(value)) throw new Error(key + ' must be a secure https URL or site-relative path');
    if (value.length > 1000) throw new Error(key + ' is too long');
    out[key] = value;
  }
  if ('title' in out && !out.title) throw new Error('Enter a banner heading');
  if ('sort_order' in out) {
    out.sort_order = Number(out.sort_order);
    if (!Number.isInteger(out.sort_order) || out.sort_order < 0 || out.sort_order > 10000) throw new Error('Display order must be a whole number from 0 to 10,000');
  }
  if ('active' in out) out.active = out.active === true || out.active === 'true';
  for (const key of ['starts_at','ends_at']) {
    if (!(key in out)) continue;
    const value = String(out[key] || '').trim();
    if (!value) out[key] = null;
    else {
      const date = new Date(value);
      if (!Number.isFinite(date.getTime())) throw new Error('Enter a valid start and end date');
      out[key] = date.toISOString();
    }
  }
  if (out.starts_at && out.ends_at && Date.parse(out.ends_at) <= Date.parse(out.starts_at)) throw new Error('End date must be after start date');
  return out;
}
module.exports = async function (req, res) {
  const admin = await requireAdmin(req, res);
  if (!admin) return;
  try {
    if (req.method === 'GET') {
      const r = await supa('/rest/v1/homepage_hero_banners?select=*&order=sort_order.asc,created_at.asc', {}, true);
      if (!r.ok) throw new Error('Could not load hero banners. Apply the homepage hero migration first.');
      return json(res, 200, { banners: await r.json() });
    }
    const body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
    if (req.method === 'POST') {
      const payload = clean(body);
      if (!payload.title || !payload.image_url) throw new Error('Heading and desktop image are required');
      payload.created_by = admin.user.id;
      const r = await supa('/rest/v1/homepage_hero_banners', { method: 'POST', headers: { Prefer: 'return=representation' }, body: JSON.stringify(payload) }, true);
      if (!r.ok) throw new Error('Could not create hero banner: ' + (await r.text()).slice(0, 180));
      return json(res, 201, { banner: (await r.json())[0] });
    }
    if (req.method === 'PATCH') {
      const id = String(body.id || '');
      if (!/^[0-9a-f-]{36}$/i.test(id)) throw new Error('Select a valid banner');
      const updates = clean(body);
      delete updates.id;
      if (!Object.keys(updates).length) throw new Error('No banner changes supplied');
      updates.updated_at = new Date().toISOString();
      const r = await supa('/rest/v1/homepage_hero_banners?id=eq.' + encodeURIComponent(id), { method: 'PATCH', headers: { Prefer: 'return=representation' }, body: JSON.stringify(updates) }, true);
      if (!r.ok) throw new Error('Could not update hero banner');
      const rows = await r.json();
      if (!rows.length) throw new Error('Hero banner not found');
      return json(res, 200, { banner: rows[0] });
    }
    if (req.method === 'DELETE') {
      const id = String(body.id || req.query?.id || '');
      if (!/^[0-9a-f-]{36}$/i.test(id)) throw new Error('Select a valid banner');
      const lookup = await supa('/rest/v1/homepage_hero_banners?id=eq.' + encodeURIComponent(id) + '&select=image_url,mobile_image_url', {}, true);
      if (!lookup.ok) throw new Error('Could not find hero banner to delete');
      const existing = (await lookup.json())[0];
      if (!existing) throw new Error('Hero banner not found');
      const r = await supa('/rest/v1/homepage_hero_banners?id=eq.' + encodeURIComponent(id), { method: 'DELETE' }, true);
      if (!r.ok) throw new Error('Could not delete hero banner');
      const paths = [existing.image_url, existing.mobile_image_url].map(value => { const marker = '/storage/v1/object/public/hero-banners/'; const at = String(value || '').indexOf(marker); return at >= 0 ? decodeURIComponent(String(value).slice(at + marker.length).split('?')[0]) : ''; }).filter(Boolean);
      if (paths.length) await supa('/storage/v1/object/hero-banners', { method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ prefixes: paths }) }, true).catch(() => null);
      return json(res, 200, { success: true });
    }
    return json(res, 405, { error: 'Method not allowed' });
  } catch (error) {
    return json(res, 400, { error: error.message || 'Hero banner request failed' });
  }
};
