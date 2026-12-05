'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');

test('December slap-and-money-drop banner and its floating controls are removed', () => {
  assert.doesNotMatch(html, /class="promo"\\s+role="region"/);
  assert.doesNotMatch(html, /promotion-countdown\\.js|floating-promo\\.(?:js|css)|december-slap-sale\\.css/);
  assert.doesNotMatch(html, /sm-promo-toolbar|sm-promo-drag|promo-slap-scene|promo-cash|promo-note/);
  assert.doesNotMatch(html, /shopmore-remove-december-money-drop-promo/);
});

test('product-based Flash Sale panel and selected-product shelf remain available', () => {
  assert.match(html, /flashDealShelfMarkup\\(products,'home'\\)/);
  assert.match(html, /shopmore-flash-panel/);
  assert.match(html, /shopmore-flash-featured/);
  assert.match(html, /Selected flash sale products/);
});

test('regular promotion cards and product-level offers remain separate from the removed December popup', () => {
  assert.match(html, /id="shopmore-promotions"/);
  assert.match(html, /id="shopmore-promotion-grid"/);
  assert.match(html, /promotions-showcase\\.js/);
  const script = fs.readFileSync(path.join(root, 'assets', 'promotions-showcase.js'), 'utf8');
  assert.match(script, /function renderProductPromotions/);
  assert.match(script, /function productEligible/);
});

test('the retired promo animation has no homepage mount point', () => {
  const homeStart = html.indexOf('function home()');
  const homeEnd = html.indexOf('\\nfunction ', homeStart + 10);
  const home = html.slice(homeStart, homeEnd);
  assert.doesNotMatch(home, /class="promo"/);
});
