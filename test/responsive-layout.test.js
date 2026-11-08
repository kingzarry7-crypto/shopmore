const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const css = fs.readFileSync(path.join(__dirname, '../assets/premium.css'), 'utf8');
const storefront = fs.readFileSync(path.join(__dirname, '../index.html'), 'utf8');

test('tracking form stacks order number, phone, and full-width action on mobile', () => {
  assert.match(storefront, /id="track-form"/);
  assert.match(css, /#track-form\s*\{[\s\S]*?grid-template-columns:minmax\(0,1fr\)!important/);
  assert.match(css, /#track-form button\[type="submit"\][\s\S]*?width:100%/);
  assert.match(css, /#track-form \.field input\{min-height:46px\}/);
});

test('tracking result stacks progress, delivery, and help cards without changing markup or behavior', () => {
  assert.match(storefront, /Order Progress|Order '\+esc\(String\(o\.id\)/i);
  assert.match(storefront, /Delivery details/);
  assert.match(storefront, /Need help\?/);
  assert.match(css, /#track-result>div\s*\{\s*grid-template-columns:minmax\(0,1fr\)!important/);
  assert.match(css, /#track-result>div>div:last-child\{display:grid;grid-template-columns:minmax\(0,1fr\)!important/);
});

test('responsive layout defines mobile, tablet, and desktop behavior with overflow guards', () => {
  assert.match(css, /@media\(max-width:767px\)/);
  assert.match(css, /@media\(min-width:768px\) and \(max-width:1023px\)/);
  assert.match(css, /@media\(max-width:380px\)/);
  assert.match(css, /html,body,#app\{width:100%;max-width:100%;min-width:0;overflow-x:clip\}/);
  assert.match(css, /box-sizing:border-box/);
});

test('all storefront routes preserve the current scroll position on navigation', () => {
  assert.match(storefront, /document\.documentElement\.style\.scrollBehavior="auto"/);
  assert.doesNotMatch(storefront, /window\.scrollTo\(0,0\)/);
  assert.match(storefront, /window\.addEventListener\("hashchange",function\(\)\{closeModal\(\);render\(false\)\}\)/);
});

test('mobile footer is anchored above the bottom navigation on short pages', () => {
  assert.doesNotMatch(storefront, /padding: 0 0 calc\(68px \+ env\(safe-area-inset-bottom\)\) !important/);
  assert.match(storefront, /id="shopmore-footer-nav-visibility"/);
  assert.match(storefront, /#app\{display:flex!important;flex-direction:column!important;min-height:calc\(100dvh - 62px\)!important/);
  assert.match(storefront, /#app>#view\{display:block!important;flex:1 0 auto!important;min-height:0!important/);
  assert.match(storefront, /#app>\.lux-footer\{flex:0 0 auto!important;margin-top:auto!important/);
  assert.doesNotMatch(storefront, /<\\\\n/);
});
