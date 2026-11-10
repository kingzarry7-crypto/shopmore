const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');

test('persisted cart and wishlist values are normalized before storefront rendering', () => {
  assert.match(html, /Array\.isArray\(f\)&&!Array\.isArray\(x\)/);
  assert.match(html, /cart=read\("shopmore_cart",\[\]\)\.filter\(function\(item\)\{return item&&typeof item==="object"&&!Array\.isArray\(item\)\}\)/);
  assert.match(html, /wishIds=read\("shopmore_wishlist",\[\]\)\.filter\(function\(id\)\{return typeof id==="string"\|\|typeof id==="number"\}\)/);
});

test('cart totals tolerate malformed individual stored entries', () => {
  assert.match(html, /function count\(\)\{return cart\.reduce\(function\(s,x\)\{return s\+Number\(x&&x\.qty\|\|0\)\},0\)\}/);
  assert.match(html, /function sub\(\)\{return cart\.reduce\(function\(s,x\)\{return s\+Number\(x&&x\.price\|\|0\)\*Number\(x&&x\.qty\|\|0\)\},0\)\}/);
});

test('header cart and saved-item number badges are hidden without disabling navigation', () => {
  assert.match(html, /id="shopmore-hide-header-count-numbers"/);
  assert.match(html, /\.lux-topbar #cart-count,\.lux-topbar #wish-count\{display:none!important\}/);
  assert.match(html, /id="cart-link"/);
});
