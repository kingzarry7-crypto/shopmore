const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');

test('product delivery origin remains explicitly unclassified until an admin chooses it', () => {
  const sql = read('supabase/migrations/20261208160000_product_delivery_information.sql');
  const admin = read('admin.html');
  const api = read('api/admin/products.js');
  assert.match(sql, /add column if not exists shipping_origin text/i);
  assert.match(sql, /shipping_origin is null or shipping_origin in \('nigeria', 'overseas'\)/i);
  assert.doesNotMatch(sql, /update public\.products\s+set\s+shipping_origin/i);
  assert.match(admin, /name="shipping_origin" required/);
  assert.match(api, /Choose whether this product ships from Nigeria or overseas/);
});

test('local and international delivery defaults are explicit and configurable', () => {
  const admin = read('admin.html');
  const api = read('api/admin/products.js');
  const productApi = read('api/products.js');
  const helper = read('api/_store-settings.js');
  assert.match(admin, /Auto: 3 local \/ 10 overseas/);
  assert.match(api, /shippingOrigin==='overseas'\?10:3/);
  assert.match(productApi, /shipping_origin,estimated_delivery_days,delivery_fee/);
  assert.match(helper, /shipping_fee: 2000/);
});

test('product page displays origin-aware delivery estimates without guessing legacy origins', () => {
  const storefront = read('index.html');
  assert.match(storefront, /Ships within Nigeria/);
  assert.match(storefront, /International shipment/);
  assert.match(storefront, /Delivery origin to be confirmed/);
  assert.match(storefront, /72 hours/);
  assert.match(storefront, /approximately .*days/);
});

test('checkout previews destination rates and product fees once, with delivery time and method', () => {
  const storefront = read('index.html');
  assert.match(storefront, /data-checkout-delivery-estimate/);
  assert.match(storefront, /data-checkout-delivery-location/);
  assert.match(storefront, /data-checkout-delivery-method/);
  assert.match(storefront, /Math\.max\(base,Number\(p\.delivery_fee\)\)/);
  assert.match(storefront, /totalEstimate=sub\(\)\+fee/);
  assert.match(read('api/orders.js'), /resolveDeliveryFee\(customer\.city, customer\.state, storeSettings\)/);
});

test('order line snapshots and the order-level fee use a single maximum charge, not per-item addition', () => {
  const sql = read('supabase/migrations/20261208160000_product_delivery_information.sql');
  assert.match(sql, /add column if not exists delivery_fee_snapshot numeric/i);
  assert.match(sql, /new\.delivery_fee_snapshot := greatest\(coalesce\(v_product\.delivery_fee, 0\), coalesce\(v_order\.shipping, 0\)\)/i);
  assert.match(sql, /max\(coalesce\(oi\.delivery_fee_snapshot, 0\)\)/i);
  assert.doesNotMatch(sql, /sum\(oi\.delivery_fee_snapshot\)/i);
  assert.match(sql, /delivery_estimate = v_estimate/);
  assert.match(sql, /delivery_address_snapshot = concat_ws/);
});

test('order confirmation displays the immutable delivery estimate and saved destination', () => {
  const storefront = read('index.html');
  const sql = read('supabase/migrations/20261208160000_product_delivery_information.sql');
  assert.match(storefront, /o\.delivery_estimate/);
  assert.match(storefront, /o\.delivery_address_snapshot/);
  assert.match(storefront, /o\.delivery_method/);
  assert.match(sql, /delivery_address_snapshot text/);
  assert.match(sql, /delivery_estimate text/);
});
