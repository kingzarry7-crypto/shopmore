'use strict';

const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const assert = require('node:assert/strict');
const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');

test('verified Flutterwave order outcomes trigger branded, deduplicated customer emails', () => {
  const notifications = read('api/_order-notifications.js');
  const webhook = read('api/flutterwave/webhook.js');
  const verify = read('api/flutterwave/verify.js');
  assert.match(notifications, /RESEND_API_KEY/);
  assert.match(notifications, /EMAIL_FROM/);
  assert.match(notifications, /Idempotency-Key/);
  assert.match(notifications, /shopmore-order-success-/);
  assert.match(notifications, /shopmore-order-failed-/);
  assert.match(notifications, /Your order is confirmed!/);
  assert.match(notifications, /Your payment was not completed/);
  assert.match(notifications, /order_items\?order_id=/);
  assert.match(webhook, /notifyOrderPayment\(\{ orderId: order\.id, event: 'success' \}\)/);
  assert.match(webhook, /notifyOrderPayment\(\{ orderId: order\.id, event: 'failed' \}\)/);
  assert.match(verify, /notifyOrderPayment\(\{orderId:order\.id,event:'success'\}\)/);
  assert.match(verify, /notifyOrderPayment\(\{orderId:order\.id,event:'failed'\}\)/);
  assert.match(webhook, /payment_status=eq\.pending&status=eq\.pending/);
  assert.match(verify, /payment_status=eq\.pending&status=eq\.pending/);
});

test('delivery stage changes send customer email as well as existing inbox and push notifications', () => {
  const notifications = read('api/_order-notifications.js');
  const delivery = read('api/admin/delivery.js');
  assert.match(delivery, /notifyOrderUpdate\(/);
  assert.match(notifications, /ShopMore delivery update:/);
  assert.match(notifications, /shopmore-delivery-/);
  assert.match(notifications, /orderUpdates === false/);
  assert.match(notifications, /tracking_code/);
});

test('new customer login devices trigger account security email with approximate network location and device details', () => {
  const endpoint = read('api/security/login-alert.js');
  const server = read('server.js');
  const html = read('index.html');
  const worker = read('cloudflare/worker.mjs');
  assert.match(server, /'\/api\/security\/login-alert': '\.\/api\/security\/login-alert\.js'/);
  assert.match(endpoint, /requireUser\(req, res\)/);
  assert.match(endpoint, /createHash\('sha256'\)/);
  assert.match(endpoint, /knownLoginDevices/);
  assert.match(endpoint, /cf-ipcountry/);
  assert.match(endpoint, /cf-ipcity/);
  assert.match(worker, /const edgeLocation = request\.cf \|\| \{\}/);
  assert.match(worker, /headers\.set\('cf-ipcity'/);
  assert.match(worker, /headers\.set\('cf-ipcountry'/);
  assert.match(endpoint, /RESEND_API_KEY/);
  assert.match(endpoint, /EMAIL_FROM/);
  assert.match(endpoint, /Idempotency-Key/); // security email is guarded by device registration before send
  assert.match(endpoint, /New login to your ShopMore account/);
  assert.match(endpoint, /Approximate location/);
  assert.match(endpoint, /Device and browser/);
  assert.match(endpoint, /Africa\/Lagos/);
  assert.match(html, /_e==="SIGNED_IN"/);
  assert.match(html, /recordShopMoreLoginAlert\(loginToken\)/);
  assert.match(html, /\/api\/security\/login-alert/);
});
