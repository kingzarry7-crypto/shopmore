const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const source = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const styles = fs.readFileSync(path.join(__dirname, '..', 'assets', 'premium.css'), 'utf8');

test('order details load tracking with the authenticated order phone and preserve My Orders cache', () => {
  assert.match(source, /fetch\("\/api\/track-order"/);
  assert.match(source, /trackingCode:o\.tracking_code,phone:o\.phone/);
  assert.match(source, /var cachedOrders=Array\.isArray\(window\.__shopMoreOrders\)/);
  assert.match(source, /shopMoreOrderTrackingPanel\(tracking,o\)/);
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
