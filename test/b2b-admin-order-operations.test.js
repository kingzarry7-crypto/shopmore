const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');

const api = read('api/admin/b2b-orders.js');
const page = read('admin.html');
const server = read('server.js');
const migration = read('supabase/migrations/20261206141323_supplier_b2b_orders_commissions_settlement.sql');
const buyerApi = read('api/b2b/orders.js');

test('admin B2B order operations require the server-side admin boundary and GET only', () => {
  assert.match(api, /requireAdmin\(req, res\)/);
  assert.match(api, /if \(req.method !== 'GET'\)/);
  assert.match(api, /Method not allowed/);
});

test('admin filters validate order and payment status against allowlists', () => {
  assert.match(api, /ORDER_STATUSES = new Set/);
  assert.match(api, /PAYMENT_STATUSES = new Set/);
  assert.match(api, /ORDER_STATUSES\.has\(status\)/);
  assert.match(api, /PAYMENT_STATUSES\.has\(paymentStatus\)/);
  assert.match(api, /limit=200/);
});

test('admin response includes B2B order line items and private order audit events', () => {
  assert.match(api, /supplier_b2b_order_items/);
  assert.match(api, /supplier_b2b_order_events/);
  assert.match(api, /event_type,from_status,to_status,note,created_at/);
  assert.match(api, /events: eventMap/);
  assert.match(migration, /create table if not exists public\.supplier_b2b_order_events/);
});

test('admin response limits buyer and supplier identity fields to display name and email', () => {
  assert.match(api, /profiles\?select=id,full_name,email/);
  assert.match(api, /seller_accounts\?select=user_id,business_name/);
  assert.doesNotMatch(api, /contact_phone|business_address|bank_account|identity_verification_ref|bank_verification_ref/);
});

test('admin B2B order endpoint does not expose payment references, commissions, net payouts or ledger records', () => {
  assert.doesNotMatch(api, /payment_reference|provider_reference|supplier_b2b_commission_ledger|commission_rate|commission_amount|supplier_net|settlement_reference/);
  assert.match(api, /payment_actions_enabled: false/);
  assert.match(api, /payout_actions_enabled: false/);
});

test('admin view exposes operational filters, counts, delivery/dispute information and audit timeline', () => {
  for (const value of ['data-tab="b2b-orders"','function b2bOrdersView()','function loadB2bOrders()','b2b-order-status','b2b-payment-status','b2b-open','b2b-disputed','Private order audit history','Read-only record']) {
    assert.ok(page.includes(value), 'missing admin operations UI feature: '+value);
  }
  assert.match(page, /tab==='b2b-orders'\?b2bOrdersView\(\)/);
  assert.match(page, /if\(tab==='b2b-orders'\)loadB2bOrders\(\)/);
});

test('B2B admin endpoint is registered in the Node API router', () => {
  assert.match(server, /'\/api\/admin\/b2b-orders': '\.\/api\/admin\/b2b-orders\.js'/);
});

test('admin B2B operations provide no mutation controls or financial action calls', () => {
  assert.doesNotMatch(api, /method:\s*'POST'|method:\s*'PATCH'|method:\s*'DELETE'|confirm_supplier_b2b_order_payment|refresh_supplier_b2b_settlement_eligibility/);
  assert.doesNotMatch(page.slice(page.indexOf('function b2bOrdersView()'),page.indexOf('function reviewsView()')), /data-verify-payment|data-refund|data-payout|confirm_supplier_b2b_order_payment|supplier-settlements/);
  assert.doesNotMatch(api+page.slice(page.indexOf('function b2bOrdersView()'),page.indexOf('function reviewsView()')), /api\.flutterwave\.com|api\.paystack\.co|checkout_url|payment_link/i);
});

test('admin and API scripts parse, while existing buyer and retail order handlers are unchanged', () => {
  assert.doesNotThrow(()=>new vm.Script(api));
  const scripts=[...page.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)]
    .filter(match=>!/\bsrc\s*=/.test(match[1])).map(match=>match[2]).filter(source=>source.trim());
  assert.ok(scripts.length>0);
  for(const source of scripts)assert.doesNotThrow(()=>new vm.Script(source));
  assert.match(buyerApi,/create_supplier_b2b_order_request/);
  assert.match(read('api/orders.js'),/active=eq\.true&select=id,title,category,price,stock,seller_id/);
});
