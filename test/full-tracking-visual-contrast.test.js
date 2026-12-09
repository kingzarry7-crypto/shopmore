const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const css = fs.readFileSync(path.join(__dirname, '..', 'assets', 'premium.css'), 'utf8');

test('full tracking page reuses the customer My Orders tracking panel and live lookup', () => {
  assert.match(html, /fetch\("\/api\/track-order"/);
  assert.match(html, /shopMoreOrderTrackingPanel\(t,order\)/);
  assert.match(html, /class=\\?"panel sm-order-tracking/);
  assert.match(html, /id="track-form" class="panel sm-track-form"/);
  assert.match(html, /Back to My Orders/);
  assert.doesNotMatch(html, /class="sm-track-result-grid"/);
  assert.doesNotMatch(html, /class="panel sm-track-timeline-card"/);
});

test('latest real tracking stop carries the animated cargo marker', () => {
  assert.match(html, /sm-order-event-cargo/);
  assert.match(html, /latest recorded stop/);
  assert.match(css, /@keyframes smCargoTravel/);
  assert.match(css, /prefers-reduced-motion:reduce\)\{#app \.sm-order-event-cargo/);
});

test('tracking lookup still verifies code and checkout phone through the existing endpoint', () => {
  assert.match(html, /JSON\.stringify\(\{trackingCode:orderId,phone:phone\}\)/);
  assert.match(html, /\/api\/track-order/);
  assert.match(html, /function shopMoreOrderTrackingPanel\(t,o\)/);
});

test('tracking timeline event cards stay full-width and readable in tracker and inbox layouts', () => {
  assert.match(css, /\.sm-order-event-card\{[^}]*grid-column:2!important/);
  assert.match(css, /\.sm-order-event-cargo\{position:absolute!important/);
  assert.match(css, /\.sm-order-event-head\{display:flex!important/);
  assert.match(css, /\.sm-order-event-state\{display:inline-flex!important/);
  assert.match(html, /var panel=shopMoreOrderTrackingPanel\(t,order\)/);
  assert.match(html, /shopMoreOrderTrackingPanel\(t,order\)/);
});
