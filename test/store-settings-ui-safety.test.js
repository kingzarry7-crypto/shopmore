const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');

test('owner dashboard exposes store settings without changing the existing private admin route', () => {
  const admin = read('admin.html');
  const script = read('admin-store-settings.js');
  assert.match(admin, /admin-store-settings\.js/);
  assert.ok(script.includes("button.dataset.tab = 'settings'"));
  assert.match(script, /\/api\/admin\/store-settings/);
  assert.match(script, /delivery_areas/);
});

test('store settings API is owner-protected and public API is read-only', () => {
  const admin = read('api/admin/store-settings.js');
  const publicApi = read('api/store-settings.js');
  assert.match(admin, /requireAdmin/);
  assert.match(admin, /req\.method !== 'PUT' && req\.method !== 'PATCH'/);
  assert.match(publicApi, /req\.method !== 'GET'/);
  assert.doesNotMatch(publicApi, /method:\s*'PATCH'|method:\s*'POST'|method:\s*'DELETE'/);
});

test('store settings migration denies browser roles and grants service-role access only', () => {
  const migration = read('supabase/migrations/20261103150000_store_settings.sql');
  assert.match(migration, /enable row level security/i);
  assert.match(migration, /revoke all .* from public, anon, authenticated/i);
  assert.match(migration, /grant select, insert, update .* to service_role/i);
  assert.match(migration, /shipping_fee numeric.*default 1500/i);
  assert.match(migration, /free_shipping_from numeric.*default 75000/i);
});

test('store settings no longer expose manual OPay or PalmPay receiving accounts', () => {
  const storefront = read('index.html');
  const settingsApi = read('api/_store-settings.js');
  const adminSettings = read('admin-store-settings.js');
  assert.doesNotMatch(storefront, /opay_account_number|palmpay_account_number|OPay transfer|PalmPay transfer/);
  assert.doesNotMatch(settingsApi, /opay_account_name|opay_account_number|palmpay_account_name|palmpay_account_number/);
  assert.doesNotMatch(adminSettings, /opay_account_name|opay_account_number|palmpay_account_name|palmpay_account_number/);
});

test('storefront announcement and shipping estimate use the public store settings', () => {
  const storefront = read('index.html');
  const script = read('storefront-settings.js');
  assert.match(storefront, /storefront-settings\.js/);
  assert.match(storefront, /window\.__shopMoreSettings/);
  assert.match(script, /settings\.announcement/);
  assert.match(script, /dispatchEvent\(new Event\('hashchange'\)\)/);
});

test('checkout delivery is calculated from persisted settings inside the database transaction', () => {
  const orders = read('api/orders.js');
  const migration = read('supabase/migrations/20261208113405_product_delivery_information.sql');
  assert.match(orders, /loadStoreSettings\(supa\)/);
  assert.match(orders, /isDeliveryAreaSupported\(customer\.city, customer\.state/);
  assert.doesNotMatch(orders, /resolveDeliveryFee|free_shipping_from:/);
  assert.match(migration, /v_settings\.free_shipping_from/);
  assert.match(migration, /v_settings\.delivery_areas/);
  assert.match(migration, /calculate_shopmore_delivery_quote/);
});
