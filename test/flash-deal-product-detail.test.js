'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const css = fs.readFileSync(path.join(__dirname, '..', 'assets', 'flash-deals.css'), 'utf8');

test('eligible flash-sale products retain a red Flash Sale panel on the product detail page', () => {
  assert.match(html, /flashCampaign=flashDealCampaign\(p\)/);
  assert.match(html, /shopmore-product-flash-panel/);
  assert.match(html, /LIMITED-TIME OFFER/);
  assert.match(html, /⚡ FLASH SALE/);
  assert.match(html, /data-flash-end=/);
});

test('product detail Flash Sale panel is compact and responsive', () => {
  assert.match(css, /\.shopmore-product-flash-panel\{[^}]*background:linear-gradient/);
  assert.match(css, /\.shopmore-product-flash-panel>strong\{[^}]*color:#dc2626/);
  assert.match(css, /@media\(max-width:600px\)\{\.shopmore-product-flash-panel/);
});

test('products without an active flash campaign do not show the product Flash Sale panel', () => {
  assert.match(html, /\(flashCampaign\?'<div class="shopmore-product-flash-panel"/);
});
