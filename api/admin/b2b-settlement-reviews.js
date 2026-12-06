'use strict';

const { json, requireAdmin, supa } = require('../_supabase');
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const REVIEW_STATUSES = new Set([
  'pending_first_approval','pending_second_approval','approved_for_manual_processing','rejected'
]);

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

function numericEqual(a, b) {
  return Number.isFinite(Number(a)) && Number.isFinite(Number(b)) &&
    Math.round(Number(a) * 100) === Math.round(Number(b) * 100);
}

function reconcile(review, ledger, order) {
  const issues = [];
  if (!ledger) issues.push('Commission ledger entry is missing.');
  if (!order) issues.push('B2B order is missing.');
  if (!ledger || !order) return { passed: false, issues };

  if (ledger.settlement_status !== 'eligible_for_review') issues.push('Commission is no longer eligible for manual review.');
  if (order.status !== 'delivered' || order.payment_status !== 'paid') issues.push('Order is not a verified paid delivery.');
  if (order.disputed_at) issues.push('Order has a dispute marker.');
  if (!ledger.delivered_at || !ledger.eligible_at) issues.push('Delivery or eligibility timestamp is missing.');
  if (ledger.eligible_at && Date.parse(ledger.eligible_at) > Date.now()) issues.push('Seven-day dispute period has not expired.');
  if (!numericEqual(Number(ledger.commission_amount) + Number(ledger.supplier_net), ledger.gross_amount)) {
    issues.push('Commission plus supplier net does not equal gross amount.');
  }
  if (!numericEqual(ledger.gross_amount, review.gross_amount_snapshot) ||
      !numericEqual(ledger.commission_amount, review.commission_amount_snapshot) ||
      !numericEqual(ledger.supplier_net, review.supplier_net_snapshot)) {
    issues.push('Live ledger amounts differ from the review snapshots.');
  }
  if (Date.parse(ledger.eligible_at || '') !== Date.parse(review.eligible_at_snapshot || '')) {
    issues.push('Eligibility timestamp differs from the review snapshot.');
  }
  if (review.status === 'approved_for_manual_processing' &&
      (!review.first_approved_by || !review.second_approved_by ||
       review.first_approved_by === review.second_approved_by)) {
    issues.push('Two distinct administrator approvals are not recorded.');
  }
  return {
    passed: issues.length === 0,
    issues,
    totals: {
      gross_amount: ledger.gross_amount,
      commission_amount: ledger.commission_amount,
      supplier_net: ledger.supplier_net
    },
    ledger_status: ledger.settlement_status,
    order_status: order.status,
    payment_status: order.payment_status
  };
}

module.exports = async function(req, res) {
  const admin = await requireAdmin(req, res);
  if (!admin) return;

  if (req.method === 'GET') {
    const requested = queryValue(req, 'status') || 'pending_first_approval,pending_second_approval';
    const statuses = requested === 'all' ? [] : requested.split(',').map(value => value.trim()).filter(Boolean);
    if (statuses.length > 4 || statuses.some(value => !REVIEW_STATUSES.has(value))) {
      return json(res, 400, { error: 'Choose valid settlement review statuses.' });
    }

    try {
      const filter = statuses.length
        ? '&status=in.(' + encodeURIComponent(statuses.map(value => '"' + value + '"').join(',')) + ')'
        : '';
      const response = await supa(
        '/rest/v1/supplier_b2b_settlement_reviews?select=id,ledger_id,order_id,supplier_id,status,gross_amount_snapshot,commission_amount_snapshot,supplier_net_snapshot,eligible_at_snapshot,first_approved_by,first_approved_at,second_approved_by,second_approved_at,rejected_by,rejected_at,latest_note,created_at,updated_at' +
          filter + '&order=created_at.desc&limit=200',
        {},
        true
      );
      if (!response.ok) throw new Error('B2B settlement review queue could not be loaded.');
      const reviews = await response.json();
      if (!Array.isArray(reviews)) throw new Error('B2B settlement review queue returned invalid data.');
      if (!reviews.length) {
        return json(res, 200, {
          reviews: [],
          summary: { pending_first_approval: 0, pending_second_approval: 0, approved_for_manual_processing: 0, rejected: 0 },
          payout_enabled: false
        });
      }

      const ledgerIds = [...new Set(reviews.map(row => String(row.ledger_id)))];
      const orderIds = [...new Set(reviews.map(row => String(row.order_id)))];
      const supplierIds = [...new Set(reviews.map(row => String(row.supplier_id)))];
      const reviewIds = [...new Set(reviews.map(row => String(row.id)))];
      const [ledgerResponse, ordersResponse, suppliersResponse, eventsResponse] = await Promise.all([
        supa('/rest/v1/supplier_b2b_commission_ledger?select=id,order_id,supplier_id,gross_amount,commission_amount,supplier_net,settlement_status,delivered_at,eligible_at& id=in.(' + encodeURIComponent(idFilter(ledgerIds)) + ')', {}, true),
        supa('/rest/v1/supplier_b2b_orders?select=id,status,payment_status,disputed_at,delivered_at,dispute_deadline,subtotal,created_at&id=in.(' + encodeURIComponent(idFilter(orderIds)) + ')', {}, true),
        supa('/rest/v1/seller_accounts?select=user_id,business_name&user_id=in.(' + encodeURIComponent(idFilter(supplierIds)) + ')', {}, true),
        supa('/rest/v1/supplier_b2b_settlement_review_events?select=id,review_id,ledger_id,order_id,actor_user_id,event_type,from_status,to_status,note,gross_amount_snapshot,commission_amount_snapshot,supplier_net_snapshot,created_at&review_id=in.(' + encodeURIComponent(idFilter(reviewIds)) + ')&order=created_at.asc', {}, true)
      ]);
      if (!ledgerResponse.ok || !ordersResponse.ok || !suppliersResponse.ok || !eventsResponse.ok) {
        throw new Error('B2B settlement reconciliation details could not be loaded.');
      }
      const ledgers = await ledgerResponse.json();
      const orders = await ordersResponse.json();
      const suppliers = await suppliersResponse.json();
      const events = await eventsResponse.json();
      const ledgerMap = new Map(ledgers.map(row => [String(row.id), row]));
      const orderMap = new Map(orders.map(row => [String(row.id), row]));
      const supplierMap = new Map(suppliers.map(row => [String(row.user_id), row]));
      const eventMap = new Map();
      events.forEach(row => {
        const list = eventMap.get(String(row.review_id)) || [];
        list.push(row);
        eventMap.set(String(row.review_id), list);
      });
      const summary = {
        pending_first_approval: reviews.filter(row => row.status === 'pending_first_approval').length,
        pending_second_approval: reviews.filter(row => row.status === 'pending_second_approval').length,
        approved_for_manual_processing: reviews.filter(row => row.status === 'approved_for_manual_processing').length,
        rejected: reviews.filter(row => row.status === 'rejected').length
      };
      return json(res, 200, {
        reviews: reviews.map(review => {
          const ledger = ledgerMap.get(String(review.ledger_id)) || null;
          const order = orderMap.get(String(review.order_id)) || null;
          return {
            ...review,
            ledger,
            order,
            supplier: supplierMap.get(String(review.supplier_id)) || null,
            reconciliation: reconcile(review, ledger, order),
            events: eventMap.get(String(review.id)) || []
          };
        }),
        summary,
        payout_enabled: false,
        note: 'Two distinct administrator approvals are a control record only. Approved cases are ready for a separate manual payment process; this system cannot initiate a payout or bank transfer.'
      });
    } catch (error) {
      console.error('ShopMore B2B settlement review queue failed:', error.message);
      return json(res, 503, { error: error.message || 'B2B settlement review is temporarily unavailable.' });
    }
  }

  if (req.method !== 'POST') return json(res, 405, { error: 'Method not allowed' });

  try {
    const body = parseBody(req);
    const reviewId = String(body.reviewId || '').trim();
    const decision = String(body.decision || '').trim();
    const note = String(body.note || '').trim();
    if (!UUID_RE.test(reviewId)) return json(res, 400, { error: 'A valid settlement review ID is required.' });
    if (!['approve','reject'].includes(decision)) return json(res, 400, { error: 'Choose approve or reject.' });
    if (note.length < 5 || note.length > 2000) {
      return json(res, 400, { error: 'Enter a reconciliation note between 5 and 2,000 characters.' });
    }

    const response = await supa('/rest/v1/rpc/admin_review_supplier_b2b_settlement', {
      method: 'POST',
      headers: { Prefer: 'return=representation' },
      body: JSON.stringify({
        p_admin_id: admin.user.id,
        p_review_id: reviewId,
        p_decision: decision,
        p_note: note
      })
    }, true);
    if (!response.ok) {
      const detail = (await response.text()).slice(0, 400);
      const status = /not found/i.test(detail) ? 404 :
        /different administrator|already closed|eligibility|reconciliation|changed after/i.test(detail) ? 409 : 400;
      return json(res, status, { error: detail || 'B2B settlement review action failed.' });
    }
    return json(res, 200, {
      result: await response.json(),
      money_moved: false,
      payout_initiated: false,
      ledger_status_changed: false,
      message: 'Settlement review recorded. No supplier payout or bank transfer has been initiated.'
    });
  } catch (error) {
    console.error('ShopMore B2B settlement review action failed:', error.message);
    return json(res, 400, { error: error.message || 'B2B settlement review failed.' });
  }
};
