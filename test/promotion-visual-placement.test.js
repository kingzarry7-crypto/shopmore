'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');

test('December slap-and-money-drop banner is removed while product Flash Deals remain', () => {
  assert.match(html, /shopmore-remove-december-money-drop-promo/);
  assert.match(html, /#app \.promo,#app \.promo\.has-promotion\{display:none!important\}/);
  assert.doesNotMatch(html, /promotion-countdown\.js/);
  assert.doesNotMatch(html, /floating-promo\.js|floating-promo\.css/);
  assert.doesNotMatch(html, /december-slap-sale\.css/);
  assert.match(html, /flashDealShelfMarkup\(products,'home'\)/);
  assert.match(html, /shopmore-flash-panel/);
});

test('the old December promotion is not generated or made draggable', () => {
  assert.doesNotMatch(html, /sm-promo-toolbar|sm-promo-drag|promo-slap-scene/);
  assert.doesNotMatch(html, /shopmoreCashBurst|shopmoreCoinBurst/);
});
