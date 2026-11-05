const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');

test('seller pages and API routes are no longer exposed', () => {
  const server = read('server.js');
  assert.doesNotMatch(server, /\/api\/seller\//);
  assert.match(server, /pathname === '\/seller\.html'/);
  assert.equal(fs.existsSync(path.join(__dirname, '..', 'seller.html')), false);
  assert.equal(fs.existsSync(path.join(__dirname, '..', 'api', '_seller.js')), false);
  assert.equal(fs.existsSync(path.join(__dirname, '..', 'api', 'seller')), false);
});

test('public catalog and checkout exclude seller-owned products', () => {
  assert.match(read('api/products.js'), /seller_id=is\.null/);
  assert.match(read('api/orders.js'), /seller_id=is\.null/);
});

test('Flutterwave customer verification rejects seller payment references', () => {
  const verify = read('api/flutterwave/verify.js');
  const webhook = read('api/flutterwave/webhook.js');
  assert.match(verify, /!\/\^SMORD_/);
  assert.match(webhook, /!\/\^SMORD_/);
  assert.doesNotMatch(verify, /seller_subscription_invoices|apply_seller_subscription_payment/);
  assert.doesNotMatch(webhook, /seller_subscription_invoices|apply_seller_subscription_payment/);
  assert.match(webhook, /customer_order/);
});

test('seller migration and historical accounting tables are retained without data deletion', () => {
  const migration = read('supabase/migrations/20261105014500_seller_marketplace_flutterwave.sql');
  assert.match(migration, /seller_accounts/);
  assert.match(migration, /seller_commissions/);
  assert.match(migration, /seller_subscription_invoices/);
  assert.doesNotMatch(migration, /drop table|delete from/i);
});
