'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const html = fs.readFileSync('index.html', 'utf8');

test('product detail uses a clean, low-panel layout without removing shopping actions', () => {
  const start = html.indexOf('<style id="shopmore-product-detail-clean-layout">');
  const end = html.indexOf('</style>', start);
  assert.ok(start >= 0 && end > start, 'clean product-detail stylesheet exists');
  const css = html.slice(start, end);
  assert.match(css, /\.shopmore-product-buybox\s*\{[^}]*background:transparent!important/s);
  assert.match(css, /\.shopmore-pickup-available/);
  assert.match(css, /\.shopmore-delivery-payment-card/);
  assert.match(css, /\.shopmore-offer-line/);
  assert.match(css, /display:none!important/);
  assert.match(html, /data-detail-add=/);
  assert.match(html, /data-buy-now=/);
  assert.match(html, /data-dqty-input=/);
  assert.match(html, /data-review-form/);
  assert.match(html, /recentlyViewedMarkup\(p\.id\)/);
  assert.match(html, /lux-recommendations/);
});
