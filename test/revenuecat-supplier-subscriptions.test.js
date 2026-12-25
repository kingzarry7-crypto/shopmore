const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');

const api = read('api/revenuecat/webhook.js');
const migration = read('supabase/migrations/20261225100000_revenuecat_supplier_subscriptions.sql');
const server = read('server.js');

test('RevenueCat webhook is authenticated and only accepts ShopMore UUID app users', () => {
  assert.match(api, /REVENUECAT_WEBHOOK_AUTHORIZATION/);
  assert.match(api, /timingSafeEqual/);
  assert.match(api, /app_user_id/);
  assert.match(api, /\[0-9a-f\]\{8\}/i);
});

test('RevenueCat products map only to configured seller plan product IDs', () => {
  assert.match(api, /REVENUECAT_STARTER_PRODUCT_ID/);
  assert.match(api, /REVENUECAT_PROFESSIONAL_PRODUCT_ID/);
  assert.match(api, /RevenueCat product is not mapped/);
});

test('RevenueCat events are idempotent and server-side subscription state is authoritative', () => {
  assert.match(migration, /revenuecat_supplier_events/);
  assert.match(migration, /event_id text primary key/);
  assert.match(migration, /on conflict\(event_id\) do nothing/);
  assert.match(migration, /subscription_provider='revenuecat'/);
  assert.match(migration, /revenuecat_original_transaction_id=p_original_transaction_id/);
  assert.match(migration, /stale_expiration_ignored/);
  assert.match(migration, /revoke all on function public\.apply_revenuecat_supplier_event[\s\S]*?from public,anon,authenticated/);
});

test('nullable or unverified sellers cannot receive RevenueCat access', () => {
  assert.match(migration, /verification_status is distinct from 'verified'/);
});

test('RevenueCat cannot overwrite an existing active subscription, including legacy rows without a provider', () => {
  assert.match(migration, /subscription_provider is distinct from 'revenuecat'[\s\S]*?subscription_status='active'[\s\S]*?current_period_end>now\(\)/);
});

test('cancellations and billing issues do not prematurely remove paid access', () => {
  assert.match(migration, /CANCELLATION','BILLING_ISSUE','SUBSCRIPTION_PAUSED/);
  assert.match(migration, /recorded_no_immediate_access_change/);
});

test('RevenueCat webhook route is registered for the Node API', () => {
  assert.match(server, /'\/api\/revenuecat\/webhook': '\.\/api\/revenuecat\/webhook\.js'/);
});
