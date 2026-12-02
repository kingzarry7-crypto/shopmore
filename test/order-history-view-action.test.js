const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const source = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const ordersStart = source.indexOf('function orders()');
const detailsStart = source.indexOf('function orderDetails()', ordersStart);
const ordersMarkup = source.slice(ordersStart, detailsStart);

test('main order history provides a View order link for every order card', () => {
  assert.ok(ordersMarkup.includes('View order'));
  assert.ok(ordersMarkup.includes('href="#/order/'));
});

test('selected order detail page includes order status, payment and tracking sections', () => {
  assert.match(source, /function orderDetails\(\)/);
  assert.match(source, /Order status/);
  assert.match(source, /Payment/);
  assert.match(source, /Delivery tracking/);
  assert.match(source, /Track this order/);
});
