'use strict';

const { json, requireAdmin, supa } = require('../_supabase');
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const REVIEW_STATUSES = new Set(['open','under_review','resolved_buyer','resolved_supplier','closed_no_action']);
const DECISIONS = new Set(['start_review','resolve_buyer','resolve_supplier','close_no_action']);

function queryValue(req, key) {
  if (req.query && req.query[key] !== undefined) return String(req.query[key] || '').trim();
  try { return new URL(req.url, 'https://shopmore.invalid').searchParams.get(key) || ''; }
  catch { return ''; }
}

function parseBody(req) {
  if (typeof req.body === 'string') return JSON.parse(req.body);
  return req.body || {};
}

function idFilter(ids) {
  return ids.map(id => '"' + String(id).replace(/[^0-9a-f-]/gi, '') + '"').join(',');
}

module.exports = async function(req, res) {
  const admin = await requireAdmin(req, res);
  if (!admin) return;

  if (req.method === 'GET') {
    const requested = queryValue(req, 'status') || 'open,under_review';
    const statuses = requested === 'all' ? [] : requested.split(',').map(value => value.trim()).filter(Boolean);
    if (statuses.length > 5 || statuses.some(value => !REVIEW_STATUSES.has(value))) {
      return json(res, 400, { error: 'Choose valid dispute review statuses.' });
    }

    try {
      const filter = statuses.length
        ? '&status=in.(' + encodeURIComponent(statuses.map(value => '"' + value + '"').join(',')) + ')'
        : '';
      const response = await supa(
        '/rest/v1/supplier_b2b_dispute_reviews?select=id,order_id,status,dispute_reason_snapshot,resolution_note,reviewed_by,reviewed_at,resolved_at,created_at,updated_at' +
          filter + '&order=created_at.desc&limit=100',
        {},
        true
      );
      if (!response.ok) throw new Error('B2B dispute review queue could not be loaded.');
      const reviews = await response.json();
      if (!Array.isArray(reviews)) throw new Error('B2B dispute review queue returned invalid data.');
      if (!reviews.length) {
        return json(res, 200, {
          disputes: [],
          summary: { open: 0, under_review: 0, resolved: 0 },
          money_actions_enabled: false
        });
      }

      const orderIds = [...new Set(reviews.map(row => String(row.order_id)))];
      const orderFilter = encodeURIComponent(idFilter(orderIds));
      const reviewIds = [...new Set(reviews.map(row => String(row.id)))];
      const reviewFilter = encodeURIComponent(idFilter(reviewIds));
      const [ordersResponse, eventsResponse] = await Promise.all([
        supa('/rest/v1/supplier_b2b_orders?select=id,buyer_user_id,supplier_id,status,payment_status,currency,subtotal,carrier,tracking_reference,delivered_at,disputed_at,dispute_deadline,dispute_reason,created_at&id=in.(' + orderFilter + ')', {}, true),
        supa('/rest/v1/supplier_b2b_dispute_review_events?select=id,review_id,order_id,actor_user_id,event_type,from_status,to_status,note,created_at&review_id=in.(' + reviewFilter + ')&order=created_at.asc', {}, true)
      ]);
      if (!ordersResponse.ok || !eventsResponse.ok) throw new Error('B2B dispute details could not be loaded.');
      const orders = await ordersResponse.json();
      const events = await eventsResponse.json();
      const buyerIds = [...new Set(orders.map(row => String(row.buyer_user_id)))];
      const supplierIds = [...new Set(orders.map(row => String(row.supplier_id)))];
      const [buyersResponse, suppliersResponse] = await Promise.all([
        supa('/rest/v1/profiles?select=id,full_name,email&id=in.(' + encodeURIComponent(idFilter(buyerIds)) + ')', {}, true),
        supa('/rest/v1/seller_accounts?select=user_id,business_name&user_id=in.(' + encodeURIComponent(idFilter(supplierIds)) + ')', {}, true)
      ]);
      if (!buyersResponse.ok || !suppliersResponse.ok) throw new Error('B2B dispute participants could not be loaded.');
      const orderMap = new Map(orders.map(row => [String(row.id), row]));
      const buyerMap = new Map((await buyersResponse.json()).map(row => [String(row.id), row]));
      const supplierMap = new Map((await suppliersResponse.json()).map(row => [String(row.user_id), row]));
      const eventMap = new Map();
      events.forEach(row => {
        const list = eventMap.get(String(row.review_id)) || [];
        list.push(row);
        eventMap.set(String(row.review_id), list);
      });
      const summary = {
        open: reviews.filter(row => row.status === 'open').length,
        under_review: reviews.filter(row => row.status === 'under_review').length,
        resolved: reviews.filter(row => ['resolved_buyer','resolved_supplier','closed_no_action'].includes(row.status)).length
      };
      return json(res, 200, {
        disputes: reviews.map(review => {
          const order = orderMap.get(String(review.order_id)) || null;
          return {
            ...review,
            order,
            buyer: order ? (buyerMap.get(String(order.buyer_user_id)) || null) : null,
            supplier: order ? (supplierMap.get(String(order.supplier_id)) || null) : null,
            events: eventMap.get(String(review.id)) || []
          };
        }),
        summary,
        money_actions_enabled: false,
        note: 'Administrative case review only. This queue cannot issue refunds, release commission, or transfer supplier funds.'
      });
    } catch (error) {
      console.error('ShopMore B2B dispute queue failed:', error.message);
      return json(res, 503, { error: error.message || 'B2B dispute queue is temporarily unavailable.' });
    }
  }

  if (req.method !== 'POST') return json(res, 405, { error: 'Method not allowed' });

  try {
    const body = parseBody(req);
    const orderId = String(body.orderId || '').trim();
    const decision = String(body.decision || '').trim();
    const note = String(body.note || '').trim();
    if (!UUID_RE.test(orderId)) return json(res, 400, { error: 'A valid disputed order ID is required.' });
    if (!DECISIONS.has(decision)) return json(res, 400, { error: 'Choose a valid dispute review action.' });
    if (note.length < 5 || note.length > 2000) {
      return json(res, 400, { error: 'Enter an administrative note between 5 and 2,000 characters.' });
    }

    const response = await supa('/rest/v1/rpc/admin_review_supplier_b2b_dispute', {
      method: 'POST',
      headers: { Prefer: 'return=representation' },
      body: JSON.stringify({
        p_admin_id: admin.user.id,
        p_order_id: orderId,
        p_decision: decision,
        p_note: note
      })
    }, true);
    if (!response.ok) {
      const detail = (await response.text()).slice(0, 400);
      const status = /not found/i.test(detail) ? 404 : /already closed|only new disputes|authorized|disputed/i.test(detail) ? 409 : 400;
      return json(res, status, { error: detail || 'B2B dispute review action failed.' });
    }
    return json(res, 200, {
      result: await response.json(),
      money_moved: false,
      refund_issued: false,
      commission_released: false,
      message: 'Dispute review recorded. No money was moved and the commission remains held.'
    });
  } catch (error) {
    console.error('ShopMore B2B dispute review action failed:', error.message);
    return json(res, 400, { error: error.message || 'B2B dispute review failed.' });
  }
};
