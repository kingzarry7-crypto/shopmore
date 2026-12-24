const { json, requireAdmin, supa } = require('../_supabase');

module.exports = async function (req, res) {
  const admin = await requireAdmin(req, res);
  if (!admin) return;

  try {
    if (req.method === 'GET') {
      const response = await supa(
        '/rest/v1/messages?user_id=eq.' + encodeURIComponent(admin.user.id) +
        '&created_by=is.null&select=id,title,body,created_at,read_at&order=created_at.desc&limit=100',
        {},
        true
      );
      if (!response.ok) throw new Error('Could not load admin notifications');
      const notifications = await response.json();
      return json(res, 200, { notifications });
    }

    if (req.method === 'PATCH') {
      const body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
      const ids = Array.isArray(body.ids) ? body.ids.map(String).filter(id => /^[0-9a-f-]{36}$/i.test(id)).slice(0, 100) : [];
      if (!ids.length) return json(res, 400, { error: 'Choose notifications to mark as read' });
      const filter = ids.map(id => '"' + id + '"').join(',');
      const response = await supa(
        '/rest/v1/messages?id=in.(' + encodeURIComponent(filter) +
        ')&user_id=eq.' + encodeURIComponent(admin.user.id) + '&created_by=is.null',
        { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ read_at: new Date().toISOString() }) },
        true
      );
      if (!response.ok) throw new Error('Could not update notification status');
      return json(res, 200, { updated: ids.length });
    }

    return json(res, 405, { error: 'Method not allowed' });
  } catch (error) {
    console.error('ShopMore admin notifications failed:', error.message);
    return json(res, 503, { error: error.message || 'Admin notifications unavailable' });
  }
};
