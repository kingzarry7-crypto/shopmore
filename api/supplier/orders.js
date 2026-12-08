'use strict';

const { json, requireUser, supa } = require('../_supabase');
const { notifyB2bOrderParticipant } = require('../_b2b-notifications');
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
function isCurrentlyEligible(account) {
  return Boolean(account &&
    account.verification_status === 'verified' &&
    account.seller_status === 'active' &&
    account.subscription_status === 'active' &&
    account.current_period_end &&
    Date.parse(account.current_period_end) > Date.now());
}

module.exports = async function(req, res) {
  const session = await requireUser(req, res);
  if (!session) return;

  try {
    const accountResponse = await supa(
      '/rest/v1/seller_accounts?user_id=eq.' + encodeURIComponent(session.user.id) +
      '&select=user_id,business_name,verification_status,seller_status,subscription_status,current_period_end,trial_ends_at&limit=1',
      {}, true
    );
    if (!accountResponse.ok) throw new Error('Could not verify your supplier account.');
    const account = (await accountResponse.json())[0] || null;
    if (!account) return json(res, 403, { error: 'A supplier application is required.' });

    if (!isCurrentlyEligible(account)) {
      return json(res, 402, {
        error: 'Your 7-day supplier trial or paid subscription has ended. Update your subscription to unlock supplier tools.',
        subscription_required: true,
        trial_ends_at: account.trial_ends_at || null,
        upgrade_url: '/seller-dashboard.html'
      });
    }

    if (req.method === 'GET') {
      const response = await supa(
        '/rest/v1/supplier_b2b_orders?select=id,buyer_user_id,status,payment_status,currency,subtotal,payment_reference,payment_provider,paid_at,accepted_at,shipped_at,delivered_at,dispute_deadline,disputed_at,dispute_reason,rejected_reason,carrier,tracking_reference,buyer_note,supplier_note,created_at,updated_at&supplier_id=eq.' +
        encodeURIComponent(session.user.id) + '&order=created_at.desc&limit=100',
        {}, true
      );
      if (!response.ok) throw new Error('Could not load supplier orders.');
      const orders = await response.json();
      if (!orders.length) return json(res, 200, { orders, payment_enabled: false });
      const ids = orders.map(order => '"' + String(order.id) + '"').join(',');
      const buyerIds = [...new Set(orders.map(order => String(order.buyer_user_id)))];
      const buyerFilter = buyerIds.map(id => '"' + id.replace(/"/g, '') + '"').join(',');
      const [itemsResponse, buyersResponse, ledgerResponse, eventsResponse] = await Promise.all([
        supa('/rest/v1/supplier_b2b_order_items?select=id,order_id,listing_id,title_snapshot,sku_snapshot,quantity,unit_price,line_total&order_id=in.(' + encodeURIComponent(ids) + ')&order=created_at.asc', {}, true),
        supa('/rest/v1/profiles?select=id,email,full_name,phone&id=in.(' + encodeURIComponent(buyerFilter) + ')', {}, true),
        supa('/rest/v1/supplier_b2b_commission_ledger?select=id,order_id,gross_amount,commission_rate,commission_amount,supplier_net,settlement_status,delivered_at,eligible_at&order_id=in.(' + encodeURIComponent(ids) + ')', {}, true),
        supa('/rest/v1/supplier_b2b_order_events?select=id,order_id,event_type,from_status,to_status,note,created_at&order_id=in.(' + encodeURIComponent(ids) + ')&order=created_at.asc', {}, true)
      ]);
      if (!itemsResponse.ok || !buyersResponse.ok || !ledgerResponse.ok || !eventsResponse.ok) throw new Error('Could not load supplier order details.');
      const items = await itemsResponse.json(), buyers = new Map((await buyersResponse.json()).map(row => [String(row.id),row]));
      const ledger = await ledgerResponse.json(), events = await eventsResponse.json(), itemMap=new Map(), ledgerMap=new Map(), eventMap=new Map();
      items.forEach(item=>{const list=itemMap.get(item.order_id)||[];list.push(item);itemMap.set(item.order_id,list)});
      ledger.forEach(item=>{const list=ledgerMap.get(item.order_id)||[];list.push(item);ledgerMap.set(item.order_id,list)});
      events.forEach(item=>{const list=eventMap.get(item.order_id)||[];list.push(item);eventMap.set(item.order_id,list)});
      return json(res,200,{
        orders:orders.map(order=>({...order,buyer:buyers.get(String(order.buyer_user_id))||null,items:itemMap.get(order.id)||[],commission_ledger:ledgerMap.get(order.id)||[],events:eventMap.get(order.id)||[]})),
        supplier:account,
        payment_enabled:false
      });
    }

    if (req.method !== 'POST') return json(res, 405, { error: 'Method not allowed' });
    const body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
    const orderId = String(body.orderId || '').trim();
    const action = String(body.action || '').trim();
    const reason = String(body.reason || '').trim();
    const carrier = String(body.carrier || '').trim();
    const trackingReference = String(body.trackingReference || '').trim();
    if (!UUID_RE.test(orderId)) return json(res, 400, { error: 'A valid supplier order ID is required.' });
    if (!['accept','reject','processing','shipped'].includes(action)) {
      return json(res, 400, { error: 'Choose a valid supplier order action.' });
    }
    if (action === 'reject' && (reason.length < 5 || reason.length > 500)) {
      return json(res, 400, { error: 'Enter a rejection reason between 5 and 500 characters.' });
    }
    if (reason.length > 500 || carrier.length > 100 || trackingReference.length > 120) {
      return json(res, 400, { error: 'Supplier order notes or delivery details exceed the allowed length.' });
    }
    if (action === 'shipped' && (carrier.length < 2 || trackingReference.length < 3)) {
      return json(res, 400, { error: 'Enter the courier and tracking reference before dispatch.' });
    }
    const response = await supa('/rest/v1/rpc/update_supplier_b2b_order', {
      method: 'POST',
      headers: { Prefer: 'return=representation' },
      body: JSON.stringify({
        p_supplier_id: session.user.id,
        p_order_id: orderId,
        p_action: action,
        p_reason: reason,
        p_carrier: carrier,
        p_tracking_reference: trackingReference
      })
    }, true);
    if (!response.ok) {
      const detail = (await response.text()).slice(0, 350);
      const status = /not found/i.test(detail) ? 404 : /only requested|payment must be verified|verified paid order/i.test(detail) ? 409 : 400;
      return json(res, status, { error: detail || 'Supplier order update failed.' });
    }
    const result = await response.json();
    const notices = {
      accept: { title: 'Supplier accepted your wholesale request', body: 'Your supplier accepted the order request. Payment is not available yet.', tag: 'accepted' },
      reject: { title: 'Supplier declined your wholesale request', body: 'Your supplier declined the order request. Open ShopMore wholesale orders for details.', tag: 'rejected' },
      processing: { title: 'Your wholesale order is being prepared', body: 'The supplier has started processing your order.', tag: 'processing' },
      shipped: { title: 'Your wholesale order has shipped', body: 'The supplier marked your order as dispatched. Open ShopMore to view delivery details.', tag: 'shipped' }
    };
    await notifyB2bOrderParticipant(orderId, 'buyer', notices[action]);
    return json(res, 200, {
      result,
      payment_enabled: false,
      message: 'Supplier order status updated. No payment or payout was initiated.'
    });
  } catch (error) {
    return json(res, 400, { error: error.message || 'Supplier orders request failed.' });
  }
};
