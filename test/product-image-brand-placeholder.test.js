const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');

test('product cards and product details use shimmer-only image placeholders', () => {
  assert.match(html, /id="shopmore-product-image-skeleton-loading"/);
  assert.match(html, /shopmoreProductImageShimmer/);
  assert.match(html, /shopmore-product-image-skeleton-loading/);
  assert.doesNotMatch(html, /id="shopmore-branded-product-image-loading"/);
  assert.doesNotMatch(html, /background-image:url\('\/assets\/shopmore-owner-logo\.png'\)/);
  assert.doesNotMatch(html, /content:"ShopMore"/);
});

test('product detail photos reveal after loading and retain an image error state', () => {
  assert.match(html, /class="detail-main-image"/);
  assert.match(html, /closest/);
  assert.match(html, /is-error/);
  assert.match(html, /\.detail-media\.is-loaded \.detail-main-image\{opacity:1\}/);
});
