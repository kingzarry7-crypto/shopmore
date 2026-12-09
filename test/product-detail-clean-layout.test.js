'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const html = fs.readFileSync('index.html', 'utf8');

test('product detail uses a clean, low-panel layout without removing shopping actions', () => {
  assert.match(html, /shopmore-product-detail-clean-layout/);
  assert.match(html, /\.shopmore-product-buybox\s*\{[^}]*background:transparent!important/s);
  assert.match(html, /\.shopmore-pickup-available\s*\{\s*display:none!important/s);
  assert.match(html, /\.shopmore-delivery-payment-card\s*\{\s*display:none!important/s);
  assert.match(html, /\.shopmore-offer-line\s*\{\s*display:none!important/s);
  assert.match(html, /data-detail-add=/);
  assert.match(html, /data-buy-now=/);
  assert.match(html, /data-dqty-input=/);
  assert.match(html, /data-review-form/);
  assert.match(html, /recentlyViewedMarkup\(p\.id\)/);
  assert.match(html, /lux-recommendations/);
});
