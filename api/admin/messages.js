const { json, requireAdmin, supa } = require('../_supabase');
const { notifyUsers } = require('../_push');
function normalizePhone(v) {
  let s = String(v || '').replace(/[\s\-()]/g, '');
  if (/^0\d{10}$/.test(s)) return '+234' + s.slice(1);
  if (/^234\d{10}$/.test(s)) return '+' + s;
  return s;
}
module.exports = async function (req, res) {
  const admin = await requireAdmin(req, res);
  if (!admin) return;
  if (req.method !== 'POST') return json(res, 405, { error: 'Method not allowed' });
  try {
    const b = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
    const title = String(b.title || '').trim();
    const body = String(b.body || '').trim();
    const target = String(b.target || 'all').trim();
    const category = String(b.category || 'announcement').trim().toLowerCase();
    if (!['announcement', 'promotion', 'warning'].includes(category)) throw new Error('Choose a valid message type');
    if (!title || !body) throw new Error('Title and message are required');
    if (title.length > 140 || body.length > 5000) throw new Error('Title must be 140 characters or less and message must be 5,000 characters or less');
    let ids = [];
    if (target === 'all') {
      for (let offset = 0; offset < 100000; offset += 1000) {
        const promotionFilter = category === 'promotion' ? '&marketing_opt_in=eq.true' : '';
        const r = await supa(`/rest/v1/profiles?select=id&role=eq.customer${promotionFilter}&order=id.asc&limit=1000&offset=${offset}`, {}, true);
        if (!r.ok) throw new Error('Could not load users');
        const page = await r.json();
        ids.push(...page.map(x => x.id));
        if (page.length < 1000) break;
      }
    } else {
      const emailTarget = target.toLowerCase(), phoneTarget = normalizePhone(target);
      const promotionFilter = category === 'promotion' ? '&marketing_opt_in=eq.true' : '';
      const r = await supa(`/rest/v1/profiles?or=(email.ilike.${encodeURIComponent(emailTarget)},phone.eq.${encodeURIComponent(phoneTarget)})&role=eq.customer${promotionFilter}&select=id&limit=2`, {}, true);
      if (!r.ok) throw new Error('Could not find user');
      ids = (await r.json()).map(x => x.id);
      if (!ids.length) throw new Error(category === 'promotion' ? 'No opted-in customer matched that email or phone' : 'No user matched that email or phone');
    }
    const rows = ids.map(user_id => ({ user_id, title, body, category, created_by: admin.user.id }));
    if (!rows.length) return json(res, 200, { sent: 0, notifications: 0, pushConfigured: Boolean(process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY), category });
    const saved = await supa('/rest/v1/messages', {
      method: 'POST', headers: { Prefer: 'return=minimal' }, body: JSON.stringify(rows)
    }, true);
    if (!saved.ok) throw new Error(await saved.text());
    let push = { sent: 0, configured: false };
    try {
      push = await notifyUsers(ids, {
        title: 'ShopMore · ' + title,
        body: body.slice(0, 180),
        url: '/#/account/inbox',
        tag: 'shopmore-message-' + Date.now()
      });
    } catch (pushError) {
      console.warn('Inbox message was saved but push delivery failed:', pushError.message);
    }
    let storefrontUpdated = false;
    if (category === 'announcement' && target === 'all') {
      try {
        const storefront = await supa('/rest/v1/store_settings?id=eq.1', {
          method: 'PATCH',
          headers: { Prefer: 'return=minimal' },
          body: JSON.stringify({ announcement: (title + ' · ' + body).slice(0, 240), updated_by: admin.user.id, updated_at: new Date().toISOString() })
        }, true);
        storefrontUpdated = storefront.ok;
        if (!storefront.ok) console.warn('Customer inbox announcement sent, but storefront banner update failed:', await storefront.text());
      } catch (storefrontError) {
        console.warn('Customer inbox announcement sent, but storefront banner update failed:', storefrontError.message);
      }
    }
    return json(res, 200, { sent: rows.length, notifications: push.sent || 0, pushConfigured: push.configured, storefrontUpdated, category });
  } catch (e) {
    return json(res, 400, { error: e.message || 'Message failed' });
  }
};
