const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');

const helper = read('api/_b2b-notifications.js');
const buyerApi = read('api/b2b/orders.js');
const supplierApi = read('api/supplier/orders.js');
const buyerPage = read('wholesale.html');
const supplierPage = read('supplier-orders.html');
const push = read('api/_push.js');
const serviceWorker = read('service-worker.js');

test('B2B push helper targets only the order participant opposite the actor', () => {
  assert.match(helper, /recipientRole === 'buyer' \? order\.buyer_user_id : order\.supplier_id/);
  assert.match(helper, /notifyUsers\(\[recipientId\]/);
  assert.match(helper, /recipientRole === 'supplier' \? '\/supplier-orders\.html' : '\/wholesale\.html#orders'/);
  assert.match(helper, /catch \(error\)/);
  assert.match(helper, /return \{ sent: 0, configured: false \}/);
  assert.doesNotMatch(helper, /payment_reference|bank_account|supplier_net|commission_amount/);
});

test('buyer order creation and buyer lifecycle actions notify the supplier after successful RPCs', () => {
  assert.match(buyerApi, /notifyB2bOrderParticipant\(createdOrderId, 'supplier'/);
  assert.match(buyerApi, /notifyB2bOrderParticipant\(orderId, 'supplier', notices\[action\]\)/);
  for (const action of ['cancel', 'confirm_delivery', 'open_dispute']) assert.ok(buyerApi.includes(action));
  assert.match(buyerApi, /confirm_supplier_b2b_delivery/);
  assert.match(buyerApi, /open_supplier_b2b_dispute/);
});

test('supplier acceptance, rejection, processing and dispatch notify the buyer', () => {
  assert.match(supplierApi, /notifyB2bOrderParticipant\(orderId, 'buyer', notices\[action\]\)/);
  for (const action of ['accept', 'reject', 'processing', 'shipped']) assert.ok(supplierApi.includes(action));
  assert.match(supplierApi, /update_supplier_b2b_order/);
});

test('buyer and supplier order APIs return only their own order event timelines', () => {
  assert.match(buyerApi, /buyer_user_id=eq\.' \+/);
  assert.match(supplierApi, /supplier_id=eq\.' \+/);
  assert.match(buyerApi, /supplier_b2b_order_events\?select=id,order_id,event_type,from_status,to_status,note,created_at/);
  assert.match(supplierApi, /supplier_b2b_order_events\?select=id,order_id,event_type,from_status,to_status,note,created_at/);
  assert.match(buyerApi, /events: eventMap\.get\(order\.id\) \|\| \[\]/);
  assert.match(supplierApi, /events:eventMap\.get\(order\.id\)\|\|\[\]/);
});

test('buyer can confirm receipt only for shipped paid orders and open disputes within the deadline', () => {
  assert.match(buyerPage, /o\.status==='shipped'&&o\.payment_status==='paid'/);
  assert.match(buyerPage, /data-confirm-delivery/);
  assert.match(buyerPage, /action:'confirm_delivery'/);
  assert.match(buyerPage, /o\.status==='delivered'.*deadline>Date\.now\(\)/);
  assert.match(buyerPage, /data-open-dispute/);
  assert.match(buyerPage, /action:'open_dispute',reason/);
  assert.match(buyerPage, /seven-day dispute period/);
  assert.match(buyerPage, /timelineHtml\(o\.events\)/);
});

test('supplier sees dispute reason, dispute deadline and order lifecycle history', () => {
  assert.match(supplierPage, /order\.dispute_reason/);
  assert.match(supplierPage, /order\.dispute_deadline/);
  assert.match(supplierPage, /timelineHtml\(order\.events\)/);
  assert.match(supplierPage, /data-order-action/);
});

test('order push is opt-in through existing subscriptions and service worker', () => {
  assert.match(push, /VAPID_PUBLIC_KEY/);
  assert.match(push, /push_subscriptions/);
  assert.match(push, /sendNotification/);
  assert.match(serviceWorker, /addEventListener\("push"/);
  assert.match(serviceWorker, /showNotification/);
  assert.match(serviceWorker, /notificationclick/);
  assert.match(supplierPage, /Order alerts are opt-in/);
});

test('B2B notification content reveals no private payment credentials or initiates transactions', () => {
  assert.doesNotMatch(helper, /payment_reference|provider_reference|checkout_url|payment_link|bank_account/);
  assert.doesNotMatch(buyerApi + supplierApi, /confirm_supplier_b2b_order_payment|checkout_url|payment_link|transfer_funds/);
});

test('buyer and supplier page inline scripts parse without breaking the retail order route', () => {
  for (const page of [buyerPage, supplierPage]) {
    const scripts = [...page.matchAll(/<script([^>]*)>([\s\S]*?)<\/script>/gi)]
      .filter(match => !/\bsrc\s*=/.test(match[1]))
      .map(match => match[2])
      .filter(source => source.trim());
    assert.ok(scripts.length > 0);
    for (const source of scripts) assert.doesNotThrow(() => new vm.Script(source));
  }
  assert.match(read('api/orders.js'), /active=eq\.true&select=id,title,category,price,stock,seller_id/);
});
