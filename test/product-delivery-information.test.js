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
  assert.equal(result.deliveryEstimate, 'Local items: within 72 hours');
  assert.equal(result.deliveryOriginSummary, 'Local');
});

test('local delivery uses the NGN 2,000 default when no city override exists', () => {
  const products = new Map([['local-1', { id: 'local-1', title: 'Local item', shipping_origin: 'nigeria' }]]);
  const result = calculateDeliveryFees([{ product_id: 'local-1', shipping_origin: 'nigeria' }], products, 'Aba', 'Abia', settings, 4150);
  assert.equal(result.deliveryFee, 2000);
});

test('overseas shipment is labelled international and estimates ten days', () => {
  const products = new Map([['overseas-1', { id: 'overseas-1', title: 'Imported item', shipping_origin: 'overseas' }]]);
  const result = calculateDeliveryFees([{ product_id: 'overseas-1', shipping_origin: 'overseas' }], products, 'Lekki', 'Lagos', settings, 4150);
  assert.equal(result.deliveryFee, 3000);
  assert.equal(result.deliveryEstimate, 'International items: approximately 10 days');
  assert.equal(result.deliveryOriginSummary, 'International');
});

test('mixed-origin cart charges once per origin group, not once per product line', () => {
  const products = new Map([
    ['local-1', { id: 'local-1', title: 'Local A', shipping_origin: 'nigeria' }],
    ['local-2', { id: 'local-2', title: 'Local B', shipping_origin: 'nigeria', delivery_fee: 3500 }],
    ['overseas-1', { id: 'overseas-1', title: 'Imported', shipping_origin: 'overseas' }]
  ]);
  const items = [
    { product_id: 'local-1', shipping_origin: 'nigeria' },
    { product_id: 'local-2', shipping_origin: 'nigeria' },
    { product_id: 'overseas-1', shipping_origin: 'overseas' }
  ];
  const result = calculateDeliveryFees(items, products, 'Ikeja', 'Lagos', settings, 20000);
  assert.equal(result.deliveryFee, 6000);
  assert.deepEqual(result.deliveryFeeBreakdown.map(x => x.delivery_fee), [3500, 2500]);
});

test('free delivery threshold removes the single combined delivery charge', () => {
  const products = new Map([['local-1', { id: 'local-1', title: 'Local item', shipping_origin: 'nigeria' }]]);
  const result = calculateDeliveryFees([{ product_id: 'local-1', shipping_origin: 'nigeria' }], products, 'Ikeja', 'Lagos', settings, 75000);
  assert.equal(result.deliveryFee, 0);
  assert.equal(result.rawDeliveryFee, 2500);
  assert.equal(result.deliveryFeeBreakdown[0].delivery_fee, 0);
});

test('legacy products with no configured origin are not falsely classified', () => {
  const products = new Map([['legacy', { id: 'legacy', title: 'Legacy item' }]]);
  const result = calculateDeliveryFees([{ product_id: 'legacy' }], products, 'Aba', 'Abia', settings, 5000);
  assert.equal(result.deliveryEstimate, 'Other items: delivery time to be confirmed');
  assert.equal(result.deliveryOriginSummary, 'Origin to be confirmed');
});

test('admin and customer screens expose configurable delivery and immutable order snapshots', () => {
  const admin = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'admin.html'), 'utf8');
  const storefront = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'index.html'), 'utf8');
  const migration = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'supabase/migrations/20261208160000_product_delivery_information.sql'), 'utf8');
  assert.match(admin, /name="shipping_origin"/);
  assert.match(admin, /name="estimated_delivery_days"/);
  assert.match(admin, /name="delivery_fee"/);
  assert.match(storefront, /data-checkout-delivery-location/);
  assert.match(storefront, /data-checkout-delivery-estimate/);
  assert.match(storefront, /estimated_delivery\|\|'To be confirmed by ShopMore'/);
  assert.match(migration, /delivery_breakdown jsonb/);
  assert.match(migration, /delivery_fee_snapshot/);
  assert.match(migration, /v_product\.shipping_origin/);
});
