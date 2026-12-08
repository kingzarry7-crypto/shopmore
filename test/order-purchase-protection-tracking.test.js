const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const source = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const styles = fs.readFileSync(path.join(__dirname, '..', 'assets', 'premium.css'), 'utf8');

test('View Tracker opens the dedicated tracking lookup with the order code and checkout phone', () => {
  assert.match(source, /href="#\/track\?order=/);
  assert.match(source, /fetch\("\/api\/track-order"/);
  assert.match(source, /trackingCode:orderId,phone:phone/);
  assert.match(source, /var panel=shopMoreOrderTrackingPanel\(t,order\)/);
  assert.ok(source.includes('Track this order'));
  assert.ok(source.includes('View Tracker'));
  assert.ok(!source.includes('shopMoreOrderTrackingPanel(tracking,o)'));
});

test('tracking panel shows courier, location, history and honest proof-of-delivery availability', () => {
  assert.match(source, /CURRENT PARCEL LOCATION/);
  assert.match(source, /COURIER TRACKING REFERENCE/);
  assert.match(source, /Tracking history/);
  assert.match(source, /delivery photo or recipient signature is not available in the tracking record/);
  assert.match(source, /Open ShopMore Agent Assistant/);
  assert.match(source, /data-open-inbox-support/);
});

test('purchase protection links to ShopMore policies without promising automatic refunds', () => {
  assert.match(source, /ShopMore Purchase Protection/);
  assert.match(source, /Returns &amp; refunds policy/);
  assert.match(source, /shipping#delivery-guarantee/);
  assert.match(source, /Refunds and reshipments require approval/);
  assert.match(source, /₦2,100 ShopMore coupon/);
});

test('order protection and tracking panels use responsive overflow-safe styles', () => {
  assert.match(styles, /\.sm-order-tracking-grid\{display:grid;grid-template-columns:1fr 1fr/);
  assert.match(styles, /@media\(max-width:600px\)/);
  assert.match(styles, /overflow-wrap:anywhere/);
});
