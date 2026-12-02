const { json, requireUser, supa } = require('./_supabase');

function bodyOf(req) {
  if (typeof req.body === 'string') return JSON.parse(req.body || '{}');
  return req.body || {};
}
function clean(value, max) { return String(value || '').trim().slice(0, max); }

module.exports = async function handler(req, res) {
  const session = await requireUser(req, res);
  if (!session) return;
  const userId = session.user.id;
  try {
    if (req.method === 'GET') {
      const r = await supa('/rest/v1/customer_addresses?select=id,label,recipient_name,phone,address,city,state,is_default,created_at&user_id=eq.' + encodeURIComponent(userId) + '&order=is_default.desc,created_at.desc', {}, true);
      if (!r.ok) throw new Error(await r.text());
      return json(res, 200, { addresses: await r.json() });
    }
    const body = bodyOf(req);
    if (req.method === 'POST' || req.method === 'PATCH') {
      const values = {
        label: clean(body.label || 'Home', 40),
        recipient_name: clean(body.recipient_name, 120),
        phone: clean(body.phone, 30),
        address: clean(body.address, 300),
        city: clean(body.city, 100),
        state: clean(body.state, 100),
        is_default: Boolean(body.is_default)
      };
      if (!values.recipient_name || !values.phone || !values.address || !values.city || !values.state) {
        return json(res, 400, { error: 'Enter the recipient, phone, street address, city and state.' });
      }
      const id = clean(body.id, 80);
      if (req.method === 'PATCH') {
        if (!id) return json(res, 400, { error: 'Address ID is required.' });
        const owned = await supa('/rest/v1/customer_addresses?id=eq.' + encodeURIComponent(id) + '&user_id=eq.' + encodeURIComponent(userId) + '&select=id', {}, true);
        if (!owned.ok) throw new Error(await owned.text());
        if (!(await owned.json()).length) return json(res, 404, { error: 'Saved address not found.' });
      }
      if (values.is_default) {
        // Clear the previous default and save the new one inside one database
        // transaction. userId comes only from the verified server-side session.
        const r = await supa('/rest/v1/rpc/set_customer_default_address', {
          method: 'POST',
          headers: { Prefer: 'return=representation' },
          body: JSON.stringify({
            p_user_id: userId,
            p_address_id: req.method === 'PATCH' ? id : null,
            p_label: values.label,
            p_recipient_name: values.recipient_name,
            p_phone: values.phone,
            p_address: values.address,
            p_city: values.city,
            p_state: values.state
          })
        }, true);
        if (!r.ok) throw new Error(await r.text());
        const rows = await r.json();
        return json(res, req.method === 'POST' ? 201 : 200, { address: rows[0] || null });
      }
      const path = req.method === 'PATCH'
        ? '/rest/v1/customer_addresses?id=eq.' + encodeURIComponent(id) + '&user_id=eq.' + encodeURIComponent(userId)
        : '/rest/v1/customer_addresses';
      const r = await supa(path, {
        method: req.method,
        headers: { Prefer: 'return=representation' },
        body: JSON.stringify({ ...values, user_id: userId })
      }, true);
      if (!r.ok) throw new Error(await r.text());
      return json(res, req.method === 'POST' ? 201 : 200, { address: (await r.json())[0] || null });
    }
    if (req.method === 'DELETE') {
      const id = clean(bodyOf(req).id || (req.query && req.query.id), 80);
      if (!id) return json(res, 400, { error: 'Address ID is required.' });
      const r = await supa('/rest/v1/customer_addresses?id=eq.' + encodeURIComponent(id) + '&user_id=eq.' + encodeURIComponent(userId), { method: 'DELETE' }, true);
      if (!r.ok) throw new Error(await r.text());
      return json(res, 200, { success: true });
    }
    return json(res, 405, { error: 'Method not allowed' });
  } catch (error) {
    return json(res, 400, { error: error.message || 'Address request failed' });
  }
};
