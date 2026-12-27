const { json, requireAdmin, supa } = require('../_supabase');

module.exports = async function handler(req, res) {
  const admin = await requireAdmin(req, res);
  if (!admin) return;
  try {
    if (req.method === 'GET') {
      const status = String(req.query?.status || '').trim();
      const allowed = ['pending','processing','shipped','delivered','cancelled'];
      let path = '/rest/v1/shopmore_point_redemptions?select=*&order=created_at.desc&limit=200';
      if (status && status !== 'all') {
        if (!allowed.includes(status)) return json(res, 400, { error: 'Choose a valid status filter.' });
        path += '&status=eq.' + encodeURIComponent(status);
      }
      const response = await supa(path, {}, true);
      if (!response.ok) throw new Error('Could not load Points Mall redemptions.');
      const rows = await response.json();
      const userIds = [...new Set(rows.map(row => row.user_id).filter(Boolean))];
      let profiles = [];
      if (userIds.length) {
        const ids = userIds.map(id => '"' + String(id).replace(/"/g, '') + '"').join(',');
        const profileResponse = await supa('/rest/v1/profiles?select=id,full_name,email,phone&id=in.(' + encodeURIComponent(ids) + ')', {}, true);
        if (!profileResponse.ok) throw new Error('Could not load customer details for redemptions.');
        profiles = await profileResponse.json();
      }
      const byId = new Map(profiles.map(profile => [profile.id, profile]));
      return json(res, 200, { redemptions: rows.map(row => ({
        ...row,
        customer: byId.get(row.user_id) || { full_name: 'ShopMore customer' }
      })) });
    }
    if (req.method === 'PATCH') {
      const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
      const id = String(body.id || '').trim();
      const status = String(body.status || '').trim();
      if (!/^[0-9a-f-]{36}$/i.test(id)) return json(res, 400, { error: 'Choose a valid redemption.' });
      if (!['processing','shipped','delivered','cancelled'].includes(status)) return json(res, 400, { error: 'Choose a valid redemption status.' });
      const result = await supa('/rest/v1/rpc/shopmore_update_point_redemption', {
        method: 'POST',
        body: JSON.stringify({
          p_redemption_id: id,
          p_admin_id: admin.user.id,
          p_status: status,
          p_tracking_reference: String(body.trackingReference || '').slice(0, 120)
        })
      }, true);
      if (!result.ok) {
        const detail = await result.text();
        let message = 'Could not update this redemption.';
        try { message = JSON.parse(detail).message || message; } catch {}
        return json(res, 400, { error: message });
      }
      return json(res, 200, { redemption: await result.json() });
    }
    return json(res, 405, { error: 'Method not allowed' });
  } catch (error) {
    return json(res, 500, { error: error.message || 'Points Mall redemption request failed.' });
  }
};
