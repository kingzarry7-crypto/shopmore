const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');

test('product cards show ShopMore branding while product photos load', () => {
  assert.match(html, /id="shopmore-branded-product-image-loading"/);
  assert.match(html, /shopmore-owner-logo\.png/);
  assert.match(html, /content:"ShopMore"/);
  assert.match(html, /onload="var box=this\.closest/);
  assert.match(html, /is-loaded/);
});

test('product detail photos reveal after loading and keep branded fallback on failure', () => {
  assert.match(html, /class="detail-main-image"/);
  assert.match(html, /closest/);
  assert.match(html, /is-error/);
  assert.match(html, /\.detail-media\.is-loaded \.detail-main-image\{opacity:1\}/);
});
