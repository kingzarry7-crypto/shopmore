const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');

test('products expose shipping origin, estimate and product delivery fee', () => {
  const api = read('api/products.js');
  const adminApi = read('api/admin/products.js');
  const admin = read('admin.html');
  assert.match(api, /shipping_origin,estimated_delivery_days,delivery_fee/);
  assert.match(adminApi, /normalizeShippingFields/);
  assert.match(adminApi, /estimated_delivery_days/);
  assert.match(adminApi, /delivery_fee/);
  assert.match(admin, /name="shipping_origin"/);
  assert.match(admin, /name="estimated_delivery_days"/);
  assert.match(admin, /name="delivery_fee"/);
  assert.match(admin, /f\.querySelector\('\[name=shipping_origin\]'\)\.value=p\.shipping_origin/);
});

test('existing products are not guessed local or international by the migration', () => {
  const migration = read('supabase/migrations/20261208113405_product_delivery_information.sql');
  assert.match(migration, /shipping_origin text not null default 'unknown'/i);
  assert.match(migration, /shipping_origin in \('nigeria', 'overseas', 'unknown'\)/i);
  assert.match(migration, /estimated_delivery_days between 1 and 365/i);
  assert.match(migration, /delivery_fee numeric\(12,2\)/i);
  assert.doesNotMatch(migration, /update public\.products\s+set\s+(shipping_origin|price)/i);
});

test('database calculates delivery from products and destination, with local and overseas defaults', () => {
  const migration = read('supabase/migrations/20261208113405_product_delivery_information.sql');
  assert.match(migration, /calculate_shopmore_delivery_quote/);
  assert.match(migration, /p\.shipping_origin = 'nigeria' then 2000/i);
  assert.match(migration, /p\.shipping_origin = 'overseas' then 10/i);
  assert.match(migration, /v_settings\.delivery_areas/i);
  assert.match(migration, /v_settings\.shipping_fee/i);
  assert.match(migration, /v_delivery_quote := public\.calculate_shopmore_delivery_quote/i);
  assert.match(migration, /delivery_breakdown jsonb not null default '\[\]'::jsonb/i);
  assert.match(migration, /v_delivery_quote->>'estimated_delivery'/);
});

test('checkout delivery preview includes destination, method, estimate and one final delivery amount', () => {
  const html = read('index.html');
  const start = html.indexOf('function checkout()');
  const end = html.indexOf('\nfunction account()', start);
  assert.ok(start >= 0 && end > start);
  const checkout = html.slice(start, end);
  assert.match(checkout, /window\.__shopMoreDeliveryQuote/);
  assert.match(checkout, /data-checkout-location/);
  assert.match(checkout, /data-checkout-method/);
  assert.match(checkout, /data-checkout-arrival/);
  assert.match(checkout, /data-checkout-shipping-amount/);
  assert.match(html, /data-checkout-method-fee/);
  assert.match(html, /function placeOrder\(form\)/);
});

test('product and order detail pages show the correct delivery origin and saved order address', () => {
  const html = read('index.html');
  assert.match(html, /shopmore-product-delivery-card/);
  assert.match(html, /Within 72 hours/);
  assert.match(html, /International shipment/);
  assert.match(html, /o\.estimated_delivery/);
  assert.match(html, /Delivery address/);
  assert.match(html, /o\.delivery_method/);
});

test('backend order creation does not accept a browser-calculated delivery fee', () => {
  const orders = read('api/orders.js');
  const migration = read('supabase/migrations/20261208113405_product_delivery_information.sql');
  assert.match(orders, /loadStoreSettings\(supa\)/);
  assert.match(orders, /isDeliveryAreaSupported\(customer\.city, customer\.state/);
  assert.doesNotMatch(orders, /resolveDeliveryFee|delivery_fee:\s*deliveryFee/);
  assert.match(migration, /v_shipping := \(v_delivery_quote->>'delivery_fee'\)::numeric/);
});

test('Flutterwave receives the persisted order total including the single database delivery charge', () => {
  const migration = read('supabase/migrations/20261208113405_product_delivery_information.sql');
  const flutterwave = read('api/flutterwave/create.js');
  assert.match(migration, /v_subtotal \+ v_shipping/);
  assert.match(flutterwave, /amount:Number\(order\.total\)\.toFixed\(2\)/);
  assert.match(migration, /shipping, total, currency/);
});

test('delivery information uses mobile-friendly responsive cards', () => {
  const css = read('assets/premium.css');
  assert.match(css, /\.shopmore-product-delivery-card/);
  assert.match(css, /\.checkout-delivery-summary/);
  assert.match(css, /\.sm-order-delivery-grid/);
  assert.match(css, /@media\(max-width:640px\)/);
});
