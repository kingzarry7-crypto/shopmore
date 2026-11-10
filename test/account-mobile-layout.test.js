const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const css = fs.readFileSync(path.join(__dirname, '../assets/premium.css'), 'utf8');

test('account dashboard becomes a single full-width column on mobile', () => {
  assert.match(css, /\.account-page \.account-dashboard\s*\{[^}]*grid-template-columns:minmax\(0,1fr\)\s*!important/);
  assert.match(css, /\.account-page \.account-content\s*\{[^}]*grid-template-columns:minmax\(0,1fr\)\s*!important/);
  assert.match(css, /\.account-page \.account-panel\s*\{[^}]*padding:14px\s*!important/);
});

test('account cards, address grid, and inbox content cannot force horizontal overflow', () => {
  assert.match(css, /\.account-page \.saved-addresses\s*\{[^}]*grid-template-columns:minmax\(0,1fr\)\s*!important/);
  assert.match(css, /\.account-page \.inbox-message-open\s*\{[^}]*width:100%\s*!important/);
  assert.match(css, /\.account-page \.account-nav\s*\{[^}]*min-width:0\s*!important/);
});

test('mobile bottom navigation fits the viewport in four equal columns', () => {
  assert.match(css, /\.lux-mobile-nav\s*\{[^}]*max-width:100vw\s*!important/);
  assert.match(css, /grid-template-columns:repeat\(4,minmax\(0,1fr\)\)\s*!important/);
});

test('storefront routes share fluid sizing and safe media/control constraints', () => {
  assert.ok(css.includes('body, #app { width:100%; min-width:0; max-width:100%; }'));
  assert.ok(css.includes('#app img, #app video, #app canvas, #app iframe { max-width:100%; }'));
  assert.ok(css.includes('.checkout-page,.checkout-layout,.checkout-main,.checkout-summary'));
  assert.ok(css.includes('#track-form,#track-result'));
});

test('cart, checkout and mobile navigation adapt at phone widths', () => {
  assert.ok(css.includes('@media(max-width:767px)'));
  assert.ok(css.includes('#app .cart-line { grid-template-columns:64px minmax(0,1fr) !important; }'));
  assert.ok(css.includes('#app .lux-mobile-nav'));
  assert.ok(css.includes('@media(max-width:390px)'));
});

test('admin dashboard uses fluid cards and keeps wide data tables inside a scroll container', () => {
  const admin = fs.readFileSync(path.join(__dirname, '../admin.html'), 'utf8');
  assert.ok(admin.includes('viewport-fit=cover'));
  assert.ok(admin.includes('.stats{grid-template-columns:repeat(2,minmax(0,1fr))}'));
  assert.ok(admin.includes('.table-wrap{width:100%;max-width:100%;overflow-x:auto'));
  assert.ok(admin.includes('@media(max-width:360px)'));
});


test('mobile account descendants cannot expand the page beyond the viewport', () => {
  assert.match(css, /#app \.account-page \*\s*\{[^}]*min-width:0\s*!important;[^}]*max-width:100%\s*!important/);
  assert.doesNotMatch(css, /@media\(max-width:767px\)\{\s*html,body\{overflow-x:hidden\}/);
});
