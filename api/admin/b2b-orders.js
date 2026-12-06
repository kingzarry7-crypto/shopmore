'use strict';

const { json, requireAdmin, supa } = require('../_supabase');

const ORDER_STATUSES = new Set([
  'requested','accepted','rejected','cancelled','paid','processing','shipped','delivered','disputed'
]);
const PAYMENT_STATUSES = new Set(['not_started','pending','paid','failed','refunded']);

function queryValue(req, key) {
  if (req.query && req.query[key] !== undefined) return String(req.query[key] || '').trim();
  try { return new URL(req.url, 'https://shopmore.invalid').searchParams.get(key) || ''; }
  catch { return ''; }
}

function idFilter(ids) {
  return ids.map(id => '"' + String(id).replace(/[^0-9a-f-]/gi, '') + '"').join(',');
}

async function readRows(path, label) {
  const rows = [];
  for (let offset = 0; offset < 10000; offset += 1000) {
    const response = await supa(path, { headers: { Range: offset + '-' + (offset + 999) } }, true);
    const raw = await response.text();
    if (!response.ok) throw new Error(label + ' could not be loaded (' + response.status + ').');
    let page;
    try { page = raw ? JSON.parse(raw) : []; }
    catch { throw new Error(label + ' returned invalid data.'); }
    if (!Array.isArray(page)) throw new Error(label + ' returned an invalid list.');
    rows.push(...page);
    if (page.length < 1000) break;
  }
  return rows;
}

async function relatedRows(table, select, orderIds, label) {
  const out = [];
  for (let offset = 0; offset < orderIds.length; offset += 50) {
    const batch = orderIds.slice(offset, offset + 50);
    const filter = encodeURIComponent(idFilter(batch));
    const rows = await readRows(
      '/rest/v1/' + table + '?select=' + select + '&order_id=in.(' + filter + ')&order=created_at.desc',
      label
    );
    out.push(...rows);
  }
  return out;
}

module.exports = async function(req, res) {
  const admin = await requireAdmin(req, res);
  if (!admin) return;
  if (req.method !== 'GET') return json(res, 405, { error: 'Method not allowed' });

  const status = queryValue(req, 'status');
  const paymentStatus = queryValue(req, 'payment_status');
  if (status && !ORDER_STATUSES.has(status)) {
    return json(res, 400, { error: 'Choose a valid B2B order status.' });
  }
  if (paymentStatus && !PAYMENT_STATUSES.has(paymentStatus)) {
    return json(res, 400, { error: 'Choose a valid B2B payment status.' });
  }

  try {
    const fields = 'id,buyer_user_id,supplier_id,status,payment_status,currency,subtotal,payment_provider,paid_at,accepted_at,shipped_at,delivered_at,dispute_deadline,disputed_at,dispute_reason,rejected_reason,carrier,tracking_reference,created_at,updated_at';
    const filters = (status ? '&status=eq.' + encodeURIComponent(status) : '') +
      (paymentStatus ? '&payment_status=eq.' + encodeURIComponent(paymentStatus) : '');
    const ordersResponse = await supa(
      '/rest/v1/supplier_b2b_orders?select=' + fields + filters + '&order=created_at.desc&limit=200',
      {},
      true
    );
    if (!ordersResponse.ok) throw new Error('B2B order operations could not be loaded.');
    const orders = await ordersResponse.json();
    if (!Array.isArray(orders)) throw new Error('B2B order operations returned an invalid list.');
    if (!orders.length) {
      return json(res, 200, {
        orders: [], summary: { total: 0, open_requests: 0, paid: 0, shipped: 0, disputed: 0 },
        has_more: false, payment_actions_enabled: false, payout_actions_enabled: false
      });
    }

    const orderIds = orders.map(row => String(row.id));
    const supplierIds = [...new Set(orders.map(row => String(row.supplier_id)))];
    const buyerIds = [...new Set(orders.map(row => String(row.buyer_user_id)))];
    const supplierFilter = encodeURIComponent(idFilter(supplierIds));
    const buyerFilter = encodeURIComponent(idFilter(buyerIds));

    const [items, events, suppliersResponse, buyersResponse] = await Promise.all([
      relatedRows('supplier_b2b_order_items', 'id,order_id,title_snapshot,sku_snapshot,quantity,unit_price,line_total,created_at', orderIds, 'B2B order items'),
      relatedRows('supplier_b2b_order_events', 'id,order_id,actor_user_id,event_type,from_status,to_status,note,created_at', orderIds, 'B2B order history'),
      supa('/rest/v1/seller_accounts?select=user_id,business_name&user_id=in.(' + supplierFilter + ')', {}, true),
      supa('/rest/v1/profiles?select=id,full_name,email&id=in.(' + buyerFilter + ')', {}, true)
    ]);
    if (!suppliersResponse.ok || !buyersResponse.ok) throw new Error('B2B participant details could not be loaded.');
    const suppliers = await suppliersResponse.json();
    const buyers = await buyersResponse.json();
    const supplierMap = new Map(suppliers.map(row => [String(row.user_id), row]));
    const buyerMap = new Map(buyers.map(row => [String(row.id), row]));
    const itemMap = new Map(), eventMap = new Map();
    items.forEach(row => {
      const list = itemMap.get(String(row.order_id)) || [];
      list.push(row); itemMap.set(String(row.order_id), list);
    });
    events.forEach(row => {
      const list = eventMap.get(String(row.order_id)) || [];
      list.push(row); eventMap.set(String(row.order_id), list);
    });

    const summary = {
      total: orders.length,
      open_requests: orders.filter(row => ['requested','accepted'].includes(row.status) && row.payment_status === 'not_started').length,
      paid: orders.filter(row => row.payment_status === 'paid').length,
      shipped: orders.filter(row => row.status === 'shipped').length,
      disputed: orders.filter(row => row.status === 'disputed').length
    };
    return json(res, 200, {
      orders: orders.map(row => ({
        ...row,
        supplier: supplierMap.get(String(row.supplier_id)) || null,
        buyer: buyerMap.get(String(row.buyer_user_id)) || null,
        items: itemMap.get(String(row.id)) || [],
        events: eventMap.get(String(row.id)) || []
      })),
      summary,
      has_more: orders.length === 200,
      payment_actions_enabled: false,
      payout_actions_enabled: false,
      note: 'Read-only operational view. Payment verification, refunds, supplier payouts and transfers are not available here.'
    });
  } catch (error) {
    return json(res, 503, { error: error.message || 'B2B order operations are temporarily unavailable.' });
  }
};
