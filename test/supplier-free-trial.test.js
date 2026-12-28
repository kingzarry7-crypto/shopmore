const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');

const migration = read('supabase/migrations/20261208000100_supplier_seven_day_free_trial.sql');
const cron = read('api/cron/release-expired.js');
const dashboard = read('seller-dashboard.html');
const subscription = read('api/supplier/subscription.js');
const listings = read('api/supplier/listings.js');
const orders = read('api/supplier/orders.js');
const workerConfig = read('wrangler.jsonc');
const storefrontWorkerConfig = read('wrangler.storefront.jsonc');

test('first manual supplier approval starts a one-time seven-day trial', () => {
  assert.match(migration, /trial_started_at is null/);
  assert.match(migration, /now\(\)\+interval '7 days'/);
  assert.match(migration, /subscription_status=case when v_start_trial then 'active'/);
  assert.match(migration, /seller_status=case[\s\S]*when v_start_trial then 'active'/);
  assert.match(migration, /not exists\(select 1 from public\.supplier_plan_invoices[\s\S]*status='successful'/);
  assert.match(migration, /not exists\(select 1 from public\.seller_subscription_payments/);
});

test('scheduled expiry locks supplier access and unpublishes previously active products', () => {
  assert.match(migration, /create or replace function public\.expire_supplier_trials/);
  assert.match(migration, /trial_ends_at <= now\(\)/);
  assert.match(migration, /subscription_status='past_due'/);
  assert.match(migration, /seller_status='pending'/);
  assert.match(migration, /update public\.products set active=false/);
  assert.match(migration, /supplier_trial_product_visibility/);
  assert.doesNotMatch(workerConfig, /"crons"\s*:/);
  assert.match(storefrontWorkerConfig, /"crons"\s*:\s*\[\s*"\*\/5 \* \* \* \*"\s*\]/);
  assert.match(cron, /expire_supplier_trials/);
  assert.match(cron, /Your ShopMore free trial has ended/);
  assert.match(cron, /Update your subscription to restore access/);
});

test('verified subscription payment restores only products that were active before expiry', () => {
  assert.match(migration, /update public\.products p set active=true/);
  assert.match(migration, /v\.was_active=true/);
  assert.match(migration, /delete from public\.supplier_trial_product_visibility/);
});

test('supplier listing and order APIs lock after trial or paid subscription expiry', () => {
  for (const api of [listings, orders]) {
    assert.match(api, /isCurrentlyEligible\(account\)/);
    assert.match(api, /subscription_required: true/);
    assert.match(api, /402/);
  }
  assert.match(subscription, /trial_started_at,trial_ends_at,trial_expired_at/);
});

test('supplier dashboard explains trial days, expiry and subscription renewal', () => {
  assert.match(dashboard, /7-day free trial is active/);
  assert.match(dashboard, /left in your free trial/);
  assert.match(dashboard, /Your free trial has ended/);
  assert.match(dashboard, /!subscriptionActive&&Date\.parse\(a\.trial_ends_at\)<=Date\.now\(\)/);
  assert.match(dashboard, /document\.getElementById\('trial-card'\)\.classList\.add\('expired'\)/);
  assert.match(dashboard, /republished after renewal/);
  const scripts = [...dashboard.matchAll(/<script>([\s\S]*?)<\/script>/g)];
  assert.equal(scripts.length, 1);
  assert.doesNotThrow(() => new vm.Script(scripts[0][1]));
});
