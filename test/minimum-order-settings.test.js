const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');

test('admin can configure and disable the minimum order requirement', () => {
  const admin = read('assets/admin-store-settings.js');
  const loadedAdminAsset = read('assets/assets/admin-store-settings.js');
  const adminPage = read('admin.html');
  assert.match(adminPage, /admin-store-settings\.js\?v=20261213-settings-timeout1/);
  assert.match(loadedAdminAsset, /Minimum checkout amount/);
  assert.match(loadedAdminAsset, /tabs\.insertBefore\(button, tabs\.children\[1\] \|\| null\)/);
  assert.match(loadedAdminAsset, /store-setting-minimum_order_amount/);
  assert.match(loadedAdminAsset, /store-setting-minimum_order_enabled/);
  assert.match(loadedAdminAsset, /data\.minimum_order_enabled = form\.querySelector/);
  assert.match(loadedAdminAsset, /data\.minimum_order_amount = Number/);
  const api = read('api/admin/store-settings.js');
  const settings = read('api/_store-settings.js');
  assert.match(admin, /minimum_order_amount/);
  assert.match(admin, /minimum_order_enabled/);
  assert.match(admin, /data\.minimum_order_enabled = form\.querySelector\('\[name="minimum_order_enabled"\]'\)\.checked/);
  assert.match(api, /minimum_order_enabled/);
  assert.match(api, /minimum_order_amount/);
  assert.match(settings, /minimum_order_enabled: true/);
  assert.match(settings, /minimum_order_amount: 15000/);
});

test('cart, checkout and server enforcement all use saved minimum-order settings', () => {
  const storefront = read('index.html');
  const orders = read('api/orders.js');
  assert.match(storefront, /function minimumOrderConfig\(\)/);
  assert.match(storefront, /minimumOrderConfig\(\)\.enabled&&sub\(\)<minimumOrderConfig\(\)\.amount/);
  assert.match(storefront, /minimumConfig\.enabled&&sub\(\)<minimumConfig\.amount/);
  assert.match(orders, /storeSettings\.minimum_order_enabled !== false/);
  assert.match(orders, /storeSettings\.minimum_order_amount/);
  assert.match(orders, /if \(minimumOrderEnabled && verifiedCartSubtotal < minimumOrderAmount\)/);
});

test('minimum-order database migration defaults to the existing ₦15,000 rule and allows disabling it', () => {
  const migration = read('supabase/migrations/20261207180000_configurable_minimum_order.sql');
  assert.match(migration, /minimum_order_enabled boolean not null default true/);
  assert.match(migration, /minimum_order_amount numeric\(12,2\) not null default 15000/);
  assert.match(migration, /check \(minimum_order_amount >= 0/);
});
