const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');

test('product cards show the ShopMore brand while product photos are loading', () => {
  assert.match(html, /id="shopmore-branded-product-image-loading"/);
  assert.match(html, /background-image:url\('\/assets\/shopmore-owner-logo\.png'\)/);
  assert.match(html, /content:"ShopMore"/);
  assert.match(html, /box\.classList\.add\(\\?'is-loaded\\?'\?\)/);
});

test('product detail photo fades in after loading and keeps branded fallback on failure', () => {
  assert.match(html, /class="detail-main-image"/);
  assert.match(html, /closest\(\\?'\.detail-media\\?'\)/);
  assert.match(html, /classList\.add\(\\?'is-error\\?'\)/);
  assert.match(html, /\.detail-media\.is-loaded \.detail-main-image\{opacity:1\}/);
});
