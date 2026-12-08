const test = require('node:test');
const assert = require('node:assert/strict');
const { calculateDeliveryFees } = require('../api/_delivery');

const settings = {
  shipping_fee: 2000,
  free_shipping_from: 75000,
  delivery_areas: [{ city: 'Ikeja', state: 'Lagos', fee: 2500 }, { city: 'Lekki', state: 'Lagos', fee: 3000 }]
};

test('local shipment defaults to NGN 2,000 and 72 hours', () => {
  const products = new Map([['local-1', { id: 'local-1', title: 'Local item', shipping_origin: 'nigeria' }]]);
  const result = calculateDeliveryFees([{ product_id: 'local-1', shipping_origin: 'nigeria' }], products, 'Ikeja', 'Lagos', settings, 4150);
  assert.equal(result.deliveryFee, 2500);
  assert.equal(result.deliveryEstimate, 'Within 72 hours');
  assert.equal(result.deliveryOriginSummary, 'Local');
});

test('local delivery uses the NGN 2,000 default when no city override exists', () => {
  const products = new Map([['local-1', { id: 'local-1', title: 'Local item', shipping_origin: 'nigeria' }]]);
  const result = calculateDeliveryFees([{ product_id: 'local-1', shipping_origin: 'nigeria' }], products, 'Aba', 'Abia', settings, 4150);
  assert.equal(result.deliveryFee, 2000);
});

test('admin does not preselect a shipping origin or delivery duration for new products', () => {
  const admin = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'admin.html'), 'utf8');
  assert.match(admin, /<select name="shipping_origin" required><option value="" selected>Choose origin<\/option>/);
  assert.doesNotMatch(admin, /<option value="nigeria" selected>/);
  assert.match(admin, /name="estimated_delivery_days" type="number" min="1" max="90" step="1" placeholder="Auto: 3 local \/ 10 overseas"/);
});

test('overseas shipment is labelled international and estimates ten days', () => {
  const products = new Map([['overseas-1', { id: 'overseas-1', title: 'Imported item', shipping_origin: 'overseas' }]]);
  const result = calculateDeliveryFees([{ product_id: 'overseas-1', shipping_origin: 'overseas' }], products, 'Lekki', 'Lagos', settings, 4150);
  assert.equal(result.deliveryFee, 3000);
  assert.equal(result.deliveryEstimate, 'Approximately 10 days');
  assert.equal(result.deliveryOriginSummary, 'International');
  const storefront = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'index.html'), 'utf8');
  assert.match(storefront, /International delivery from ₦2,000/);
});

test('mixed-origin cart charges once per origin group, not once per product line', () => {
  const products = new Map([
    ['local-1', { id: 'local-1', title: 'Local A', shipping_origin: 'nigeria' }],
    ['local-2', { id: 'local-2', title: 'Local B', shipping_origin: 'nigeria', product_delivery_fee: 3500 }],
    ['overseas-1', { id: 'overseas-1', title: 'Imported', shipping_origin: 'overseas' }]
  ]);
  const items = [
    { product_id: 'local-1', shipping_origin: 'nigeria' },
    { product_id: 'local-2', shipping_origin: 'nigeria' },
    { product_id: 'overseas-1', shipping_origin: 'overseas' }
  ];
  const result = calculateDeliveryFees(items, products, 'Ikeja', 'Lagos', settings, 20000);
  assert.equal(result.deliveryFee, 6000);
  assert.deepEqual(result.deliveryFeeBreakdown.map(x => x.fee), [3500, 2500]);
});

test('free delivery threshold removes the single combined delivery charge', () => {
  const products = new Map([['local-1', { id: 'local-1', title: 'Local item', shipping_origin: 'nigeria' }]]);
  const result = calculateDeliveryFees([{ product_id: 'local-1', shipping_origin: 'nigeria' }], products, 'Ikeja', 'Lagos', settings, 75000);
  assert.equal(result.deliveryFee, 0);
  assert.equal(result.rawDeliveryFee, 2500);
  assert.equal(result.deliveryFeeBreakdown[0].fee, 0);
});

test('legacy products with no configured origin are not falsely classified', () => {
  const products = new Map([['legacy', { id: 'legacy', title: 'Legacy item' }]]);
  const result = calculateDeliveryFees([{ product_id: 'legacy' }], products, 'Aba', 'Abia', settings, 5000);
  assert.equal(result.deliveryEstimate, 'To be confirmed by ShopMore');
  assert.equal(result.deliveryOriginSummary, 'Origin to be confirmed');
});

test('selecting a saved address refreshes the checkout delivery estimate', () => {
  const storefront = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'index.html'), 'utf8');
  assert.match(storefront, /updateDeliveryEstimate\(cf\)/);
});

test('admin and customer screens expose configurable delivery and immutable order snapshots', () => {
  const admin = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'admin.html'), 'utf8');
  const storefront = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'index.html'), 'utf8');
  const migration = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'supabase/migrations/20261208120511_product_delivery_information_legacy_origin_compat.sql'), 'utf8');
  assert.match(admin, /name="shipping_origin"/);
  assert.match(admin, /name="estimated_delivery_days"/);
  assert.match(admin, /name="product_delivery_fee"/);
  assert.match(storefront, /data-checkout-delivery-location/);
  assert.match(storefront, /data-checkout-delivery-estimate/);
  assert.match(storefront, /delivery_estimate\|\|'To be confirmed by ShopMore'/);
  assert.match(storefront, /o\.delivery_method\|\|'Standard delivery'/);
  assert.match(storefront, /o\.delivery_origin_summary\|\|'To be confirmed'/);
  assert.match(storefront, /money\(o\.shipping\)/);
  assert.match(storefront, /money\(o\.total\)/);
  assert.match(migration, /delivery_fee_breakdown jsonb/);
  assert.match(migration, /product_delivery_fee_snapshot/);
  assert.match(migration, /v_product\.shipping_origin/);
});


test('admin must explicitly choose shipping origin without forcing legacy API callers into a false origin', () => {
  const admin = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'admin.html'), 'utf8');
  const api = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'api/admin/products.js'), 'utf8');
  assert.match(admin, /name="shipping_origin" required/);
  assert.match(admin, /<option value="" selected>Choose origin<\/option>/);
  assert.match(api, /shipping_origin: null, estimated_delivery_days: null, product_delivery_fee: null/);
  assert.match(api, /Choose whether this product ships from Nigeria or overseas/);
  assert.doesNotMatch(api, /body\.shipping_origin \|\| \(required \? 'nigeria'/);
});

test('server delivery calculation feeds the saved order and Flutterwave charges the saved order total', () => {
  const orders = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'api/orders.js'), 'utf8');
  const payment = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'api/flutterwave/create.js'), 'utf8');
  assert.match(orders, /calculateDeliveryFees\(orderItems, productMap, customer\.city, customer\.state, storeSettings, verifiedCartSubtotal\)/);
  assert.match(orders, /delivery_fee: rawDeliveryFee/);
  assert.match(orders, /delivery_estimate: delivery\.deliveryEstimate/);
  assert.match(payment, /amount:Number\(order\.total\)\.toFixed\(2\)/);
});

test('checkout labels the product subtotal and one combined delivery fee clearly', () => {
  const storefront = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'index.html'), 'utf8');
  assert.match(storefront, /<span>Product subtotal<\/span>/);
  assert.match(storefront, /<span>Delivery fee<\/span>/);
  assert.match(storefront, /data-checkout-delivery-estimate/);
  assert.match(storefront, /data-checkout-delivery-location/);
});


test('Flutterwave receives the saved order total after server-side delivery calculation', () => {
  const orders = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'api/orders.js'), 'utf8');
  const payment = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'api/flutterwave/create.js'), 'utf8');
  assert.match(orders, /calculateDeliveryFees\(orderItems, productMap, customer\.city, customer\.state, storeSettings, verifiedCartSubtotal\)/);
  assert.match(orders, /delivery_fee: rawDeliveryFee/);
  assert.match(orders, /delivery_estimate: delivery\.deliveryEstimate/);
  assert.match(payment, /amount:Number\(order\.total\)\.toFixed\(2\)/);
});
