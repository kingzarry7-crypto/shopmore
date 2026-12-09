const { json, requireAdmin, supa } = require('../_supabase');
const { notifyOrderUpdate } = require('../_order-notifications');
const { requestProductReviewsForOrder } = require('../_review-invitations');

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const DELIVERY_STATES = [
  'not_started',
  'packing',
  'packed',
  'dispatched',
  'in_transit',
  'delivered',
  'failed_delivery',
  'return_requested',
  'returned'
];

module.exports = async function (req, res) {
  const admin = await requireAdmin(req, res);
  if (!admin) return;

  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
    const orderId = String(req.query?.orderId || body.orderId || '').trim();
    if (!UUID.test(orderId)) return json(res, 400, { error: 'A valid order ID is required' });
    if (req.method === 'GET') {
      const response = await supa(
        '/rest/v1/order_delivery_history?order_id=eq.' + encodeURIComponent(orderId) +
        '&select=id,from_status,to_status,courier,tracking_reference,delivery_location,delivery_note,failure_reason,return_reason,changed_by_email,changed_at&order=changed_at.desc&limit=50',
        {},
        true
      );
      if (!response.ok) throw new Error((await response.text()).slice(0, 300) || 'Delivery history unavailable');
      return json(res, 200, { history: await response.json() });
    }

    if (req.method !== 'PATCH') return json(res, 405, { error: 'Method not allowed' });

    const deliveryStatus = String(body.deliveryStatus || '').trim();
    const courier = String(body.courier || '').trim();
    const trackingReference = String(body.trackingReference || '').trim();
    const deliveryNote = String(body.deliveryNote || '').trim();
    const currentLocation = String(body.currentLocation || '').trim();
    const failureReason = String(body.failureReason || '').trim();
    const returnReason = String(body.returnReason || '').trim();

    if (!DELIVERY_STATES.includes(deliveryStatus) || deliveryStatus === 'not_started') {
      return json(res, 400, { error: 'Choose a valid next delivery stage' });
    }
    if (courier.length > 100 || trackingReference.length > 120 || deliveryNote.length > 1000 ||
        failureReason.length > 500 || returnReason.length > 500 || currentLocation.length > 160) {
      return json(res, 400, { error: 'Delivery details exceed the allowed length' });
    }
    if (['dispatched', 'in_transit'].includes(deliveryStatus) && !courier) {
      return json(res, 400, { error: 'Enter the courier or delivery service before dispatch' });
    }
    if (deliveryStatus === 'failed_delivery' && failureReason.length < 3) {
      return json(res, 400, { error: 'A failure reason of at least 3 characters is required' });
    }
    if (deliveryStatus === 'return_requested' && returnReason.length < 3) {
      return json(res, 400, { error: 'A return reason of at least 3 characters is required' });
    }

    const lookup = await supa(
      '/rest/v1/orders?id=eq.' + encodeURIComponent(orderId) +
      '&select=id,user_id,tracking_code,payment_status,delivery_status,delivery_location',
      {},
      true
    );
    if (!lookup.ok) throw new Error('Order lookup failed');
    const rows = await lookup.json();
    if (!rows.length) return json(res, 404, { error: 'Order not found' });
    const order = rows[0];

    if (['dispatched', 'in_transit', 'delivered'].includes(deliveryStatus) &&
        order.payment_status !== 'paid') {
      return json(res, 409, { error: 'Flutterwave must confirm the customer payment before dispatch or delivery' });
    }

    const response = await supa('/rest/v1/rpc/update_order_delivery_with_location_and_history', {
      method: 'POST',
      headers: { Prefer: 'return=representation' },
      body: JSON.stringify({
        p_order_id: orderId,
        p_delivery_status: deliveryStatus,
        p_courier: courier || null,
        p_tracking_reference: trackingReference || null,
        p_delivery_note: deliveryNote || null,
        p_failure_reason: failureReason || null,
        p_return_reason: returnReason || null,
        p_current_location: currentLocation || null,
        p_changed_by: admin.user.id,
        p_changed_by_email: String(admin.user.email || '').toLowerCase()
      })
    }, true);
    if (!response.ok) throw new Error((await response.text()).slice(0, 300) || 'Delivery update failed');
    const result = await response.json();
    if (result && result.changed !== false) {
      const labels = {
        packing: 'being prepared',
        packed: 'packed and ready',
        dispatched: 'dispatched',
        in_transit: 'in transit',
        delivered: 'delivered',
        failed_delivery: 'delivery attempt unsuccessful',
        return_requested: 'return requested',
        returned: 'returned'
      };
      const reference = order.tracking_code || order.id.slice(0, 8).toUpperCase();
      const details = [
        'Your ShopMore order ' + reference + ' is now ' + (labels[deliveryStatus] || deliveryStatus.replace(/_/g, ' ')) + '.',
        courier ? 'Courier: ' + courier + '.' : '',
        trackingReference ? 'Tracking reference: ' + trackingReference + '.' : '',
        currentLocation ? 'Current location: ' + currentLocation + '.' : '',
        deliveryNote,
        failureReason ? 'Delivery note: ' + failureReason : '',
        returnReason ? 'Return note: ' + returnReason : ''
      ].filter(Boolean).join(' ');
      await notifyOrderUpdate({
        userId: order.user_id,
        adminId: admin.user.id,
        orderId,
        title: 'Order delivery update',
        body: details,
        eventKey: deliveryStatus + '-' + (result.changed_at || Date.now())
      });
      if (deliveryStatus === 'delivered' && order.delivery_status !== 'delivered') {
        await requestProductReviewsForOrder(orderId).catch(error => console.warn('ShopMore review invitation could not be sent:', error.message));
      }
    }
    return json(res, 200, { result });
  } catch (error) {
    return json(res, 400, { error: error.message || 'Delivery update failed' });
  }
};
