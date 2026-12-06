'use strict';

const { json, requireUser, supa } = require('../_supabase');
const { notifyB2bOrderParticipant } = require('../_b2b-notifications');
const { b2bPaymentsEnabled } = require('../_b2b-opay');
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function parseBody(req) {
  if (typeof req.body === 'string') return JSON.parse(req.body);
  return req.body || {};
}

module.exports = async function(req, res) {
  const session = await requireUser(req, res);
  if (!session) return;

  try {
    if (req.method === 'GET') {
      const response = await supa(
        '/rest/v1/supplier_b2b_orders?select=id,supplier_id,status,payment_status,currency,subtotal,payment_reference,payment_provider,paid_at,accepted_at,shipped_at,delivered_at,dispute_deadline,disputed_at,dispute_reason,rejected_reason,carrier,tracking_reference,buyer_note,supplier_note,created_at,updated_at&buyer_user_id=eq.' +
        encodeURIComponent(session.user.id) + '&order=created_at.desc&limit=100',
        {}, true
      );
      if (!response.ok) throw new Error('Could not load your supplier order requests.');
      const orders = await response.json();
      if (!orders.length) return json(res, 200, { orders, payment_enabled: b2bPaymentsEnabled() });

      const ids = orders.map(order => '"' + String(order.id) + '"').join(',');
      const supplierIds = [...new Set(orders.map(order => String(order.supplier_id)))];
      const supplierFilter = supplierIds.map(id => '"' + id.replace(/"/g, '') + '"').join(',');
      const [itemsResponse, supplierResponse, eventsResponse] = await Promise.all([
        supa('/rest/v1/supplier_b2b_order_items?select=id,order_id,listing_id,title_snapshot,sku_snapshot,quantity,unit_price,line_total&order_id=in.(' + encodeURIComponent(ids) + ')&order=created_at.asc', {}, true),
        supa('/rest/v1/seller_accounts?select=user_id,business_name&user_id=in.(' + encodeURIComponent(supplierFilter) + ')', {}, true),
        supa('/rest/v1/supplier_b2b_order_events?select=id,order_id,event_type,from_status,to_status,note,created_at&order_id=in.(' + encodeURIComponent(ids) + ')&order=created_at.asc', {}, true)
      ]);
      if (!itemsResponse.ok || !supplierResponse.ok || !eventsResponse.ok) throw new Error('Could not load supplier order details.');
      const items = await itemsResponse.json();
      const suppliers = new Map((await supplierResponse.json()).map(row => [String(row.user_id), row]));
      const events = await eventsResponse.json();
      const itemMap = new Map(), eventMap = new Map();
      items.forEach(item => { const list=itemMap.get(item.order_id)||[]; list.push(item); itemMap.set(item.order_id,list); });
      events.forEach(event => { const list=eventMap.get(event.order_id)||[]; list.push(event); eventMap.set(event.order_id,list); });
      return json(res, 200, {
        orders: orders.map(order => ({
          ...order,
          supplier: suppliers.get(String(order.supplier_id)) || null,
          items: itemMap.get(order.id) || [],
          events: eventMap.get(order.id) || []
        })),
        payment_enabled: b2bPaymentsEnabled()
      });
    }

    if (req.method === 'POST') {
      const body = parseBody(req);
      const supplierId = String(body.supplierId || '').trim();
      if (!UUID_RE.test(supplierId)) return json(res, 400, { error: 'Choose a valid supplier.' });
      if (!Array.isArray(body.items) || body.items.length < 1 || body.items.length > 30) {
        return json(res, 400, { error: 'Choose between 1 and 30 supplier products.' });
      }
      const seen = new Set();
      const items = body.items.map(item => {
        const listingId = String(item && item.listingId || '').trim();
        const quantity = Number(item && item.quantity);
        if (!UUID_RE.test(listingId)) throw new Error('A supplier product reference is invalid.');
        if (seen.has(listingId)) throw new Error('Each supplier product can appear only once in an order request.');
        seen.add(listingId);
        if (!Number.isSafeInteger(quantity) || quantity < 1 || quantity > 1000000) {
          throw new Error('Product quantities must be whole numbers between 1 and 1,000,000.');
        }
        return { listing_id: listingId, quantity };
      });
      const buyerNote = String(body.buyerNote || '').trim();
      if (buyerNote.length > 1000) return json(res, 400, { error: 'Buyer note must be 1,000 characters or fewer.' });

      const response = await supa('/rest/v1/rpc/create_supplier_b2b_order_request', {
        method: 'POST',
        headers: { Prefer: 'return=representation' },
        body: JSON.stringify({
          p_buyer_id: session.user.id,
          p_supplier_id: supplierId,
          p_items: items,
          p_buyer_note: buyerNote
        })
      }, true);
      if (!response.ok) {
        const detail = (await response.text()).slice(0, 350);
        const status = /no longer eligible|not approved|below the minimum|only .* available/i.test(detail) ? 409 : 400;
        return json(res, status, { error: detail || 'Could not create supplier order request.' });
      }
      const result = await response.json();
      const created = Array.isArray(result) ? result[0] : result;
      const createdOrderId = created && (created.order_id || created.id);
      if (createdOrderId) await notifyB2bOrderParticipant(createdOrderId, 'supplier', {
        title: 'New wholesale order request',
        body: 'A buyer has sent you a wholesale order request. Review it in your supplier workspace.',
        tag: 'requested'
      });
      return json(res, 201, {
        order: result,
        payment_enabled: false,
        stock_reserved: false,
        message: 'Order request sent to the supplier. No payment has been taken and stock is not reserved.'
      });
    }

    if (req.method === 'PATCH') {
      const body = parseBody(req);
      const orderId = String(body.orderId || '').trim();
      const action = String(body.action || '').trim();
      if (!UUID_RE.test(orderId)) return json(res, 400, { error: 'A valid supplier order ID is required.' });
      if (!['cancel','confirm_delivery','open_dispute'].includes(action)) {
        return json(res, 400, { error: 'Choose a valid buyer order action.' });
      }
      let path, args;
      if (action === 'cancel') {
        path = '/rest/v1/rpc/cancel_supplier_b2b_order_request';
        args = { p_buyer_id: session.user.id, p_order_id: orderId };
      } else if (action === 'confirm_delivery') {
        path = '/rest/v1/rpc/confirm_supplier_b2b_delivery';
        args = { p_buyer_id: session.user.id, p_order_id: orderId };
      } else {
        const reason = String(body.reason || '').trim();
        if (reason.length < 10 || reason.length > 1000) return json(res, 400, { error: 'Describe the dispute in 10 to 1,000 characters.' });
        path = '/rest/v1/rpc/open_supplier_b2b_dispute';
        args = { p_buyer_id: session.user.id, p_order_id: orderId, p_reason: reason };
      }
      const response = await supa(path, {
        method: 'POST',
        headers: { Prefer: 'return=representation' },
        body: JSON.stringify(args)
      }, true);
      if (!response.ok) {
        const detail = (await response.text()).slice(0, 350);
        const status = /not found/i.test(detail) ? 404 : /outside the dispute window|only an unpaid|only a verified|only an accepted/i.test(detail) ? 409 : 400;
        return json(res, status, { error: detail || 'Could not update supplier order.' });
      }
      const result = await response.json();
      const notices = {
        cancel: { title: 'Wholesale order cancelled', body: 'The buyer cancelled this unpaid wholesale order request.', tag: 'cancelled' },
        confirm_delivery: { title: 'Delivery confirmed', body: 'The buyer confirmed receipt. The seven-day dispute period has started.', tag: 'delivered' },
        open_dispute: { title: 'Wholesale order dispute opened', body: 'The buyer opened a dispute. Review the order details in your supplier workspace.', tag: 'disputed' }
      };
      await notifyB2bOrderParticipant(orderId, 'supplier', notices[action]);
      return json(res, 200, { result, payment_enabled: false });
    }

    return json(res, 405, { error: 'Method not allowed' });
  } catch (error) {
    return json(res, 400, { error: error.message || 'Supplier orders request failed.' });
  }
};
