const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');

test('admin delivery controls support custom parcel stops', () => {
  const admin = read('admin.html');
  const api = read('api/admin/delivery.js');
  assert.match(admin, /Current location \/ stop/);
  assert.match(admin, /name="currentLocation"/);
  assert.match(admin, /Keep current:/);
  assert.match(admin, /currentLocation:f\.get\('currentLocation'\)/);
  assert.match(api, /p_current_location: currentLocation/);
});

test('customer tracking exposes the current location and each historical stop', () => {
  const api = read('api/track-order.js');
  const storefront = read('index.html');
  assert.match(api, /delivery_location/);
  assert.match(api, /currentLocation: order\.delivery_location/);
  assert.match(api, /location: item\.delivery_location/);
  assert.match(storefront, /CURRENT PARCEL LOCATION/);
  assert.match(storefront, /Location: /);
  assert.match(storefront, /function shopMoreOrderTimeline\(t\)/);
});

test('My Orders opens the dedicated working tracker instead of duplicating tracking inline', () => {
  const storefront = read('index.html');
  assert.ok(storefront.includes('Track this order'));
  assert.ok(storefront.includes('View Tracker'));
  assert.ok(storefront.includes('href="#/track?order=\'+encodeURIComponent(o.tracking_code||\'\')+\'">View Tracker'));
  assert.ok(storefront.includes('var panel=shopMoreOrderTrackingPanel(t,order)'));
  assert.ok(!storefront.includes('shopMoreOrderTrackingPanel(tracking,o)'));
});

test('delivery settings accept city-specific NGN fees and checkout uses the selected destination', () => {
  const settingsUi = read('assets/admin-store-settings.js');
  const settingsApi = read('api/admin/store-settings.js');
  const helper = read('api/_store-settings.js');
  const orders = read('api/orders.js');
  const storefront = read('index.html');
  assert.match(settingsUi, /City, State, delivery fee in NGN/);
  assert.match(settingsApi, /Each delivery fee must be a valid NGN amount/);
  assert.match(helper, /function resolveDeliveryFee\(city, state, settings\)/);
  assert.match(orders, /calculateDeliveryFees\(orderItems, productMap, customer.city, customer.state, storeSettings, verifiedCartSubtotal\)/);
  assert.match(read('api/_delivery.js'), /resolveDeliveryFee\(city, state, settings\)/);
  assert.match(storefront, /updateDeliveryEstimate/);
});

test('delivery location migration stores current and historical stops without changing existing order totals', () => {
  const migration = read('supabase/migrations/20261202133000_delivery_locations_and_city_rates.sql');
  assert.match(migration, /add column if not exists delivery_location text/i);
  assert.match(migration, /order_delivery_history/i);
  assert.match(migration, /p_current_location text/i);
  assert.match(migration, /grant execute .* to service_role/i);
  assert.doesNotMatch(migration, /update public\.orders\s+set\s+shipping\s*=/i);
});
