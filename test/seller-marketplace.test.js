const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');

test('supplier dashboard is exposed while legacy seller routes remain disabled', () => {
  const server = read('server.js');
  const dashboard = read('seller-dashboard.html');
  const subscriptionApi = read('api/supplier/subscription.js');
  assert.doesNotMatch(server, /\/api\/seller\//);
  assert.match(server, /seller-dashboard\.html/);
  assert.match(server, /pathname === '\/seller\.html'/);
  assert.equal(fs.existsSync(path.join(__dirname, '..', 'seller-dashboard.html')), true);
  assert.equal(fs.existsSync(path.join(__dirname, '..', 'seller.html')), false);
  assert.equal(fs.existsSync(path.join(__dirname, '..', 'api', '_seller.js')), false);
  assert.equal(fs.existsSync(path.join(__dirname, '..', 'api', 'seller')), false);
  assert.match(subscriptionApi, /requireUser\(req, res\)/);
  assert.match(dashboard, /verified&&subActive&&a\.seller_status==='active'/);
});

test('approved supplier products are exposed to retail catalogue and protected by seller-aware checkout', () => {
  const products = read('api/products.js');
  const orders = read('api/orders.js');
  const migration = read('supabase/migrations/20261208120000_supplier_retail_storefront_publishing.sql');
  assert.doesNotMatch(products, /seller_id=is\.null/);
  assert.doesNotMatch(orders, /seller_id=is\.null/);
  assert.match(migration, /v_listing\.status='approved'/);
  assert.match(migration, /v_listing\.retail_price[\s\S]*?into public\.products/);
  assert.match(migration, /v_supplier\.current_period_end>now\(\)/);
});

test('retail Flutterwave verification stays isolated while the webhook routes SMSUB references to supplier billing', () => {
  const verify = read('api/flutterwave/verify.js');
  const webhook = read('api/flutterwave/webhook.js');
  assert.match(verify, /!\/\^SMORD_/);
  assert.match(webhook, /ref\.startsWith\('SMSUB_'\)/);
  assert.match(webhook, /if \(!\/\^SMORD_/);
  assert.match(webhook, /applySupplierSubscriptionPayment/);
  assert.doesNotMatch(verify, /supplier_plan_invoices|apply_supplier_plan_invoice_payment/);
  assert.match(webhook, /customer_order/);
  assert.match(webhook, /flutterwave-signature/);
});

test('seller migration and historical accounting tables are retained without data deletion', () => {
  const migration = read('supabase/migrations/20261105014500_seller_marketplace_flutterwave.sql');
  assert.match(migration, /seller_accounts/);
  assert.match(migration, /seller_commissions/);
  assert.match(migration, /seller_subscription_invoices/);
  assert.doesNotMatch(migration, /drop table|delete from/i);
});
