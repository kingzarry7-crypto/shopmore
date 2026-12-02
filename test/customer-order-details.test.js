const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const source = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');

test('account order cards open the selected order detail route', () => {
  assert.ok(source.includes("href=\"#/order/'+encodeURIComponent(o.id)+'\">View order"));
  assert.ok(source.includes('route:"order-detail",orderId:parts[1]||""'));
});

test('order detail is loaded from the authenticated customer orders API', () => {
  assert.match(source, /function orderDetails\(\)/);
  assert.match(source, /api\("\/api\/orders",undefined,"GET"\)/);
  assert.match(source, /String\(item\.id\)===id/);
  assert.match(source, /This order is unavailable on your account/);
});

test('tracking can resolve the checkout phone from the signed-in customer order', () => {
  assert.match(source, /if\(!phone&&profile\)/);
  assert.match(source, /tracking_code\|\|""\)\.toUpperCase\(\)===orderId\.toUpperCase\(\)/);
  assert.match(source, /route\.phone=String\(own\.phone\)/);
  assert.match(source, /fetch\("\/api\/track-order"/);
});

test('customer order details link to the ShopMore Delivery Guarantee policy', () => {
  assert.match(source, /order-delivery-guarantee/);
  assert.match(source, /₦2,100 ShopMore coupon/);
  assert.match(source, /\/shipping#delivery-guarantee/);
});
