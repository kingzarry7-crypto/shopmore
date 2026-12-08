const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');

test('product delivery settings are read by the public catalogue and admin editor', () => {
  const productApi = read('api/products.js');
  const admin = read('admin.html');
  const adminApi = read('api/admin/products.js');
  assert.match(productApi, /shipping_origin,estimated_delivery_days,delivery_fee/);
  assert.match(admin, /name="shipping_origin" required/);
  assert.match(admin, /name="estimated_delivery_days"/);
  assert.match(admin, /name="delivery_fee"/);
  assert.match(adminApi, /Choose whether this product ships from Nigeria or overseas/);
  assert.match(adminApi, /shippingOrigin==='overseas'\?10:3/);
});

test('product page displays local, international, and unclassified delivery states', () => {
  const storefront = read('index.html');
  assert.match(storefront, /Ships within Nigeria/);
  assert.match(storefront, /International shipment/);
  assert.match(storefront, /Delivery origin to be confirmed/);
  assert.match(storefront, /72 hours/);
  assert.match(storefront, /approximately .*days/);
});

test('checkout uses the database delivery quote for location-specific fee and estimate', () => {
  const storefront = read('index.html');
  const api = read('api/delivery-quote.js');
  const server = read('server.js');
  assert.match(storefront, /fetch\("\/api\/delivery-quote"/);
  assert.match(storefront, /data-checkout-delivery-estimate/);
  assert.match(storefront, /data-checkout-delivery-location/);
  assert.match(storefront, /data-checkout-delivery-method/);
  assert.match(storefront, /submit\.disabled=true/);
  assert.match(api, /calculate_shopmore_delivery_quote/);
  assert.match(api, /p_items: productIds\.map/);
  assert.match(server, /'\/api\/delivery-quote': '\.\/api\/delivery-quote\.js'/);
});

test('order confirmation displays the saved delivery quote, fee, address and method', () => {
  const storefront = read('index.html');
  assert.match(storefront, /o\.estimated_delivery/);
  assert.match(storefront, /o\.shipping/);
  assert.match(storefront, /\[o\.address,o\.city,o\.state\]/);
  assert.match(storefront, /o\.delivery_method/);
});

test('the existing order creation route keeps the database RPC authoritative for payment total', () => {
  const orders = read('api/orders.js');
  assert.match(orders, /rpc\/create_shopmore_order/);
  assert.match(orders, /created\.order/);
  assert.doesNotMatch(orders, /resolveDeliveryFee|delivery_fee: deliveryFee/);
});
