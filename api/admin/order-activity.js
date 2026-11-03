const { json, requireAdmin, supa } = require('../_supabase');

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

module.exports = async function (req, res) {
  const admin = await requireAdmin(req, res);
  if (!admin) return;

  const orderId = String(req.query?.orderId || '');
  if (!UUID.test(orderId)) return json(res, 400, { error: 'A valid order ID is required' });

  try {
    const orderResponse = await supa('/rest/v1/orders?id=eq.' + encodeURIComponent(orderId) + '&select=id', {}, true);
    if (!orderResponse.ok) throw new Error('Order lookup failed');
    const orders = await orderResponse.json();
    if (!orders.length) return json(res, 404, { error: 'Order not found' });

    if (req.method === 'GET') {
      const [notesResponse, historyResponse] = await Promise.all([
        supa('/rest/v1/admin_order_notes?order_id=eq.' + encodeURIComponent(orderId) + '&select=id,note,created_by,created_by_email,created_at&order=created_at.desc', {}, true),
        supa('/rest/v1/order_status_history?order_id=eq.' + encodeURIComponent(orderId) + '&select=id,from_status,to_status,changed_by,changed_by_email,changed_at&order=changed_at.desc', {}, true)
      ]);
      if (!notesResponse.ok) throw new Error('Order notes could not be loaded: ' + (await notesResponse.text()).slice(0, 200));
      if (!historyResponse.ok) throw new Error('Order status history could not be loaded: ' + (await historyResponse.text()).slice(0, 200));
      return json(res, 200, { notes: await notesResponse.json(), history: await historyResponse.json() });
    }

    if (req.method === 'POST') {
      const body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
      const note = String(body.note || '').trim();
      if (!note || note.length > 4000) return json(res, 400, { error: 'A note between 1 and 4,000 characters is required' });
      const inserted = await supa('/rest/v1/admin_order_notes', {
        method: 'POST',
        headers: { Prefer: 'return=representation' },
        body: JSON.stringify({
          order_id: orderId,
          note,
          created_by: admin.user.id,
          created_by_email: String(admin.user.email || '').toLowerCase()
        })
      }, true);
      if (!inserted.ok) throw new Error('Could not save order note: ' + (await inserted.text()).slice(0, 200));
      return json(res, 201, { note: (await inserted.json())[0] });
    }

    return json(res, 405, { error: 'Method not allowed' });
  } catch (error) {
    return json(res, 500, { error: error.message || 'Order activity unavailable' });
  }
};
