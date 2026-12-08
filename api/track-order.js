const { json, supa } = require('./_supabase');

const attempts = new Map();
const WINDOW_MS = 10 * 60 * 1000;
const MAX_ATTEMPTS = 12;

function normalizePhone(value) {
  return String(value || '').replace(/\D/g, '');
}

function phoneMatches(saved, supplied) {
  const a = normalizePhone(saved);
  const b = normalizePhone(supplied);
  if (a.length < 10 || b.length < 10) return false;
  return a.slice(-10) === b.slice(-10);
}

function allowAttempt(key) {
  const now = Date.now();
  const current = attempts.get(key);
  if (!current || now - current.startedAt > WINDOW_MS) {
    attempts.set(key, { startedAt: now, count: 1 });
    if (attempts.size > 5000) {
      for (const [candidate, value] of attempts) {
        if (now - value.startedAt > WINDOW_MS) attempts.delete(candidate);
      }
    }
    return true;
  }
  current.count += 1;
  return current.count <= MAX_ATTEMPTS;
}

module.exports = async function (req, res) {
  if (req.method !== 'POST') return json(res, 405, { error: 'Method not allowed' });
  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
    const code = String(body.trackingCode || '').trim().toUpperCase();
    const phone = String(body.phone || '').trim();
    const ip = String(req.headers?.['x-forwarded-for'] || req.socket?.remoteAddress || 'unknown').split(',')[0].trim();
    if (!allowAttempt(ip)) return json(res, 429, { error: 'Too many tracking attempts. Please try again later.' });
    if (!/^SM-20\d{2}-[A-F0-9]{10}$/.test(code) || phone.length < 7 || phone.length > 40) {
      return json(res, 400, { error: 'Enter a valid tracking code and the phone number used at checkout.' });
    }

    const orderResponse = await supa(
      '/rest/v1/orders?tracking_code=eq.' + encodeURIComponent(code) +
      '&select=id,tracking_code,created_at,status,delivery_status,delivery_courier,delivery_tracking_reference,delivery_location,delivery_updated_at,delivered_at,city,state,phone&limit=1',
      {},
      true
    );
    if (!orderResponse.ok) throw new Error('Tracking is temporarily unavailable');
    const orders = await orderResponse.json();
    const order = orders[0];
    if (!order || !phoneMatches(order.phone, phone)) {
      return json(res, 404, { error: 'We could not find an order matching those details. Check the code and phone number.' });
    }

    const [historyResponse, statusHistoryResponse] = await Promise.all([
      supa(
        '/rest/v1/order_delivery_history?order_id=eq.' + encodeURIComponent(order.id) +
        '&select=from_status,to_status,courier,tracking_reference,delivery_location,delivery_note,changed_at&order=changed_at.asc&limit=50',
        {},
        true
      ),
      supa(
        '/rest/v1/order_status_history?order_id=eq.' + encodeURIComponent(order.id) +
        '&select=from_status,to_status,changed_at&order=changed_at.asc&limit=50',
        {},
        true
      )
    ]);
    if (!historyResponse.ok || !statusHistoryResponse.ok) throw new Error('Tracking history is temporarily unavailable');
    const history = await historyResponse.json();
    const statusHistory = await statusHistoryResponse.json();
    // Older orders can have a delivered_at timestamp without a matching
    // delivery-history row. Preserve the final delivery milestone so the
    // tracker and inbox timeline do not stop at the previous courier scan.
    const deliveryHistory = history.map(item => ({
      from: item.from_status,
      to: item.to_status,
      courier: item.courier,
      courierReference: item.tracking_reference,
      location: item.delivery_location || null,
      note: item.delivery_note,
      at: item.changed_at
    }));
    const hasDeliveredEvent = deliveryHistory.some(item => item.to === 'delivered');
    if (!hasDeliveredEvent && (order.delivered_at || order.delivery_status === 'delivered')) {
      deliveryHistory.push({
        from: null,
        to: 'delivered',
        courier: order.delivery_courier || null,
        courierReference: order.delivery_tracking_reference || null,
        location: order.delivery_location || null,
        note: null,
        at: order.delivered_at || order.delivery_updated_at || null
      });
    }
    deliveryHistory.sort((a, b) => {
      const aTime = Date.parse(a.at || '') || 0;
      const bTime = Date.parse(b.at || '') || 0;
      return aTime - bTime;
    });
    return json(res, 200, {
      tracking: {
        code: order.tracking_code,
        placedAt: order.created_at,
        orderStatus: order.status || 'pending',
        orderHistory: statusHistory.map(item => ({
          from: item.from_status,
          to: item.to_status,
          at: item.changed_at
        })),
        deliveryStatus: order.delivery_status || 'not_started',
        courier: order.delivery_courier || null,
        courierReference: order.delivery_tracking_reference || null,
        currentLocation: order.delivery_location || null,
        deliveryUpdatedAt: order.delivery_updated_at || null,
        deliveredAt: order.delivered_at || null,
        destination: [order.city, order.state].filter(Boolean).join(', '),
        history: deliveryHistory
      }
    });
  } catch (error) {
    return json(res, 500, { error: error.message || 'Tracking is temporarily unavailable' });
  }
};
