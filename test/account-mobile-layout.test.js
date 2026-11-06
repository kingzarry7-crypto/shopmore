const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const css = fs.readFileSync(path.join(__dirname, '../assets/premium.css'), 'utf8');

test('account dashboard becomes a single full-width column on mobile', () => {
  assert.match(css, /\.account-page \.account-dashboard\s*\{[^}]*grid-template-columns:minmax\(0,1fr\)!important/);
  assert.match(css, /\.account-page \.account-content\s*\{[^}]*grid-template-columns:minmax\(0,1fr\)!important/);
  assert.match(css, /\.account-page \.account-panel\s*\{[^}]*padding:14px!important/);
});

test('account cards, address grid, and inbox content cannot force horizontal overflow', () => {
  assert.match(css, /\.account-page \.saved-addresses\s*\{[^}]*grid-template-columns:minmax\(0,1fr\)!important/);
  assert.match(css, /\.account-page \.inbox-message-open\s*\{[^}]*width:100%!important/);
  assert.match(css, /\.account-page \.account-nav\s*\{[^}]*min-width:0!important/);
});

test('mobile bottom navigation fits the viewport in four equal columns', () => {
  assert.match(css, /\.lux-mobile-nav\s*\{[^}]*max-width:100vw!important/);
  assert.match(css, /grid-template-columns:repeat\(4,minmax\(0,1fr\)\)!important/);
});


test('storefront routes share fluid sizing and safe media/control constraints', () => {
  assert.match(css, /#app, body \{ width:100%; min-width:0; max-width:100%; \}/);
  assert.match(css, /#app img, #app video, #app canvas, #app iframe \{ max-width:100%; \}/);
  assert.match(css, /#app :where\(\.checkout-page[\s\S]*?#track-result\) \{ min-width:0; max-width:100%; \}/);
});

test('cart, checkout and mobile navigation adapt at phone widths', () => {
  assert.match(css, /@media\(max-width:767px\)/);
  assert.match(css, /#app \.cart-line \{ grid-template-columns:64px minmax\(0,1fr\) !important; \}/);
  assert.match(css, /#app \.lux-mobile-nav/);
  assert.match(css, /@media\(max-width:390px\)/);
});

test('admin dashboard uses fluid cards and keeps wide data tables inside a scroll container', () => {
  const admin = fs.readFileSync(path.join(__dirname, '../admin.html'), 'utf8');
  assert.match(admin, /viewport-fit=cover/);
  assert.match(admin, /\.stats\{grid-template-columns:repeat\(2,minmax\(0,1fr\)\)\}/);
  assert.match(admin, /\.table-wrap\{width:100%;max-width:100%;overflow-x:auto/);
  assert.match(admin, /@media\(max-width:360px\)/);
});
