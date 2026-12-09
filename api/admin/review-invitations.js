'use strict';

const { json, requireAdmin, supa } = require('../_supabase');
const { requestProductReviewsForOrder } = require('../_review-invitations');

module.exports = async function (req, res) {
  const admin = await requireAdmin(req, res);
  if (!admin) return;
  if (req.method !== 'POST') return json(res, 405, { error: 'Method not allowed' });
  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
    const offset = Math.max(0, Math.min(100000, Number.parseInt(body.offset, 10) || 0));
    const limit = 50;
    const response = await supa('/rest/v1/orders?payment_status=eq.paid&user_id=not.is.null&or=(delivery_status.eq.delivered,status.eq.delivered)' +
      '&select=id&order=created_at.asc,id.asc&limit=' + limit + '&offset=' + offset, {}, true);
    if (!response.ok) throw new Error('Could not load historical delivered orders');
    const orders = await response.json();
    let sent = 0, skipped = 0, failed = 0;
    for (const order of orders) {
      try {
        const result = await requestProductReviewsForOrder(order.id);
        if (result.sent) sent++;
        else skipped++;
      } catch (error) {
        failed++;
        console.warn('ShopMore historical review invitation failed for order', order.id, error.message);
      }
    }
    return json(res, 200, {
      processed: orders.length, sent, skipped, failed,
      nextOffset: offset + orders.length,
      done: orders.length < limit
    });
  } catch (error) {
    return json(res, 400, { error: error.message || 'Could not send historical review invitations' });
  }
};
