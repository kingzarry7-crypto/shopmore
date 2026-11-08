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
  assert.match(storefront, /#app\{display:block!important;min-height:0!important;height:auto!important/);
  assert.match(storefront, /#app>#view\{display:block!important;flex:none!important;min-height:0!important/);
  assert.match(storefront, /#app>\.lux-footer\{display:block!important;flex:none!important;margin:0!important;margin-top:0!important/);
  assert.doesNotMatch(storefront, /#app>#view\{[^}]*min-height:45vh!important/);
  assert.doesNotMatch(storefront, /#app>\.lux-footer\{[^}]*margin-top:auto!important/);
  assert.doesNotMatch(storefront, /<\\\\n/);
});


test('storefront has a persistent customer light/dark switch and monochrome theme tokens', () => {
  assert.match(storefront, /data-theme-switch/);
  assert.match(storefront, /shopmore_color_mode/);
  assert.match(storefront, /data-shopmore-theme="dark"/);
  assert.match(storefront, /--sm-bg:#fff/);
  assert.match(storefront, /--sm-text:#111/);
  assert.match(storefront, /--sm-positive:#16803c/);
  assert.match(storefront, /--sm-negative:#c62828/);
  assert.match(storefront, /window\.scrollTo\(0,preservedScrollY\)/);
  assert.doesNotMatch(storefront, /personal\.scrollIntoView\(\{behavior:"smooth"/);
});

test('customer theme preference is reapplied after storefront routes are re-rendered', () => {
  assert.match(storefront, /new MutationObserver\(function\(\)\{apply\(current\(\)\)\}\)\.observe\(document\.body,\{childList:true,subtree:true\}\)/);
  assert.match(storefront, /localStorage\.setItem\(key,next\)/);
});

test('dark-mode switch stays visible in the mobile header without squeezing the cart', () => {
  assert.match(storefront, /grid-template-columns:40px minmax\(0,1fr\) 40px 38px!important/);
  assert.match(storefront, /lux-actions\{display:flex!important;grid-column:4!important/);
  assert.match(storefront, /lux-actions #account-link,#app \.lux-actions #wishlist-button\{display:none!important/);
  assert.match(storefront, /querySelectorAll\("\[data-theme-switch\]"\)/);
});

test('admin dashboard uses the matching white-and-black responsive design with semantic status colors', () => {
  const admin = fs.readFileSync(path.join(__dirname, '../admin.html'), 'utf8');
  assert.match(admin, /id="shopmore-admin-monochrome"/);
  assert.match(admin, /--brand:#111/);
  assert.match(admin, /status\.status-success\{background:#dcfce7/);
  assert.match(admin, /status\.status-danger\{background:#fee2e2/);
  assert.match(admin, /@media\(max-width:767px\)/);
});

test('theme observer does not create an endless mutation loop by rewriting an unchanged label', () => {
  assert.match(storefront, /var labelText=mode==="dark"\?"Light mode":"Dark mode";if\(label&&label\.textContent!==labelText\)label\.textContent=labelText/);
});
