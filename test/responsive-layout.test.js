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
  assert.match(storefront, /html,body\{margin:0;padding:0;width:100%;max-width:100%;overflow-x:hidden/);
  assert.match(css, /box-sizing:border-box/);
});

test('all storefront routes preserve the current scroll position on navigation', () => {
  assert.match(storefront, /document\.documentElement\.style\.scrollBehavior="auto"/);
  assert.doesNotMatch(storefront, /window\.scrollTo\(0,0\)/);
  assert.match(storefront, /window\.addEventListener\("hashchange",function\(\)\{closeModal\(\);render\(false\)\}\)/);
});

test('mobile footer follows content without trailing flex space and clears the bottom navigation', () => {
  assert.doesNotMatch(storefront, /padding: 0 0 calc\(68px \+ env\(safe-area-inset-bottom\)\) !important/);
  assert.match(storefront, /id="shopmore-unified-responsive-layout-v2"/);
  assert.match(css, /--nav-h:54px/);
  assert.match(storefront, /#app\{padding-bottom:0!important\}\.lux-footer\{padding-bottom:calc\(18px \+ var\(--nav-h\) \+ env\(safe-area-inset-bottom, 0px\)\)!important\}#app>#view\{padding-bottom:0!important\}/);
  assert.match(storefront, /\.lux-mobile-nav\{[^}]*height:var\(--nav-h\);min-height:calc\(var\(--nav-h\) \+ env\(safe-area-inset-bottom,0px\)\)/);
  assert.match(storefront, /\.lux-footer \.footer-bottom\{display:flex!important;position:static!important;margin-bottom:0!important;transform:none!important\}/);
  assert.match(storefront, /\.lux-mobile-nav-copyright\{display:none!important\}/);
  assert.match(css, /--nav-h:54px/);
  assert.match(storefront, /#app\{display:flex;flex:0 0 auto;flex-direction:column;min-width:0;width:100%;max-width:100%;margin:0;padding:0\}/);
  assert.match(storefront, /#app>#view,main\{flex:0 0 auto;min-width:0;margin:0\}/);
  assert.match(storefront, /#app>\.lux-footer,#app>footer\{flex:0 0 auto;margin:0\}/);
  assert.doesNotMatch(storefront, /#app\{display:flex;flex:1 0 auto;/);
  assert.doesNotMatch(storefront, /#app>\.lux-footer,#app>footer\{flex-shrink:0;margin:0;margin-top:auto\}/);
  assert.doesNotMatch(storefront, /display:block!important;min-height:0!important;height:auto!important/);
  assert.doesNotMatch(storefront, /shopmore-temporary-footer-(debug|diagnostic)/);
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
  assert.match(storefront, /requestAnimationFrame\(function\(\)\{requestAnimationFrame\(restore\)\}\)/);
  assert.match(storefront, /document\.documentElement\.style\.scrollBehavior="auto"/);
  assert.doesNotMatch(storefront, /personal\.scrollIntoView\(\{behavior:"smooth"/);
});

test('customer theme preference is reapplied after storefront routes are re-rendered', () => {
  assert.match(storefront, /new MutationObserver\(function\(\)\{apply\(current\(\)\)\}\)\.observe\(document\.body,\{childList:true,subtree:true\}\)/);
  assert.match(storefront, /localStorage\.setItem\(key,next\)/);
});

test('theme control is in customer settings rather than the header and the cart is compact', () => {
  assert.doesNotMatch(storefront, /class="action theme-switch"[^>]*data-theme-switch/);
  assert.match(storefront, /settings-appearance[\s\S]*?data-theme-switch/);
  assert.match(storefront, /settings-theme-control/);
  assert.match(storefront, /lux-bag#cart-link\{width:34px!important;height:34px!important;min-width:34px!important/);
  assert.match(storefront, /class="lux-bag-emoji" aria-hidden="true">🛒/);
  assert.match(storefront, /shopmore-header-icon-cleanup-v1/);
  assert.ok(storefront.includes("#app .lux-search #search-button{"));
  assert.ok(storefront.includes("border:0!important;border-radius:0!important;"));
  assert.ok(storefront.includes("background:transparent!important;box-shadow:none!important;color:inherit!important;"));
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

test('final storefront theme overrides legacy green, cream, and gold settings surfaces', () => {
  assert.match(storefront, /id="shopmore-final-monochrome"/);
  assert.match(storefront, /settings-page \.settings-security\{background:var\(--sm-surface-2/);
  assert.match(storefront, /settings-page \.settings-row\{background:var\(--sm-surface/);
  assert.match(storefront, /--brand:#111!important/);
  assert.match(storefront, /settings-theme-control/);
});

test('final customer theme is consistent across header, account, order history, cards, and bottom navigation', () => {
  assert.match(storefront, /id="shopmore-final-theme-v2"/);
  assert.match(storefront, /#app \.lux-topbar\{display:grid!important/);
  assert.match(storefront, /#app \.lux-header\{background:var\(--sm-surface\)!important/);
  assert.match(storefront, /#app \.account-order-row\{border-color:var\(--sm-border\)!important/);
  assert.match(storefront, /#app \.lux-mobile-nav\{background:var\(--sm-surface\)!important/);
  assert.match(storefront, /#shopmore-install-button\{z-index:90!important/);
  assert.match(storefront, /html\.shopmore-account-route #shopmore-install-button/);
  assert.match(storefront, /html\[data-shopmore-theme="dark"\]/);
  assert.match(storefront, /--sm-positive:#16803c/);
  assert.match(storefront, /--sm-negative:#c62828/);
});

test('PWA cache is versioned for the monochrome storefront release', () => {
  const worker = fs.readFileSync(path.join(__dirname, '../service-worker.js'), 'utf8');
  assert.match(worker, /const CACHE_NAME = "shopmore-pwa-v\d+-[a-z0-9-]+"/);
});

test('account, orders, and tracking routes show a readable loading state while their data is fetched', () => {
  assert.match(storefront, /Loading your account…/);
  assert.match(storefront, /Loading your orders…/);
  assert.match(storefront, /Loading tracking details…/);
  assert.match(storefront, /shopmore-route-loading/);
});


test('cart quantity and remove actions update in place without replacing the storefront or resetting scroll', () => {
  assert.match(storefront, /function updateCartLineQuantity\(index,delta\)[\s\S]*?refreshCartPageTotals\(\);\}/);
  assert.match(storefront, /function removeCartLine\(index\)[\s\S]*?refreshCartPageTotals\(\);\}/);
  assert.doesNotMatch(storefront, /function updateCartLineQuantity\(index,delta\)[^}]*render\(false\)/);
  assert.match(storefront, /data-cart-line-total/);
  assert.match(css, /html\{scroll-behavior:auto!important;overflow-anchor:auto!important\}/);
});


test('wishlist heart taps update their controls in place without re-rendering the page', () => {
  const start = storefront.indexOf("function toggleWish(id)");
  const end = storefront.indexOf("\nfunction showWishlist()", start);
  assert.ok(start >= 0 && end > start);
  const handler = storefront.slice(start, end);
  assert.doesNotMatch(handler, /render\(false\)/);
  assert.match(handler, /button\.classList\.toggle\("active",adding\)/);
  assert.match(handler, /button\.setAttribute\("aria-pressed"/);
});


test('temporary homepage gap diagnostic overlay is removed from the public storefront', () => {
  assert.doesNotMatch(storefront, /var q=new URLSearchParams\(location\.search\)[\s\S]*?d\.id='dbg'/);
  assert.doesNotMatch(storefront, /id='dbg'/);
});
test('document scrolling stays native across touch, wheel, and trackpad devices', () => {
  assert.match(css, /html,body\{\s*scroll-behavior:auto!important;\s*overscroll-behavior-y:auto!important;\s*\}/);
  assert.match(css, /#app\{touch-action:pan-y pinch-zoom\}/);
});


test('checkout does not leave a large empty tail above the footer', () => {
  assert.match(storefront, /id="shopmore-checkout-footer-clearance"/);
  assert.match(storefront, /#app \.checkout-page\{padding-bottom:20px!important\}/);
  assert.match(storefront, /@media\(max-width:767px\)\{#app \.checkout-page\{padding-bottom:14px!important\}\}/);
});



test('tablet and desktop full-bleed hero copy has a readable dark overlay', () => {
  assert.ok(css.includes('@media(min-width:768px)'));
  assert.ok(css.includes('#app #view .hero-photo:after'));
  assert.ok(css.includes('rgba(0,0,0,.76) 100%'));
  assert.ok(css.includes('width:min(66%,720px)!important;max-width:720px!important;'));
  assert.ok(css.includes('#app #view .hero-copy h1,#app #view .hero-copy h1 .sm-liquid-glyph,'));
  assert.ok(css.includes('color:#fff!important;text-shadow:0 2px 14px rgba(0,0,0,.42)!important'));
  assert.ok(css.includes('#app #view .hero-real-cta{background:#15803d!important;color:#fff!important}'));
});


test('tablet hero copy clears the previous-slide arrow', () => {
  assert.ok(css.includes('@media(min-width:768px)'));
  assert.ok(css.includes('#app #view .hero-copy{padding-left:64px!important}'));
});


test('mobile hero pagination clears the fixed bottom navigation', () => {
  assert.ok(css.includes('#app #view .hero-dots{'));
  assert.ok(css.includes('bottom:calc(var(--nav-h,64px) + env(safe-area-inset-bottom,0px) + 10px)!important'));
});


test('tablet carousel arrows stay above hero copy', () => {
  assert.ok(css.includes('html body #app #view .hero-arrow{top:38%!important}'));
});

test('customer account dashboard uses the professional responsive navigation and premium panel styling', () => {
  assert.match(storefront, /id="shopmore-account-professional-redesign"/);
  assert.match(storefront, /\.account-dashboard\{grid-template-columns:minmax\(205px,245px\) minmax\(0,1fr\)/);
  assert.match(storefront, /\.account-sidebar\{position:static;display:flex;gap:7px;overflow-x:auto/);
  assert.match(storefront, /\.account-panel\{padding:clamp\(17px,2\.5vw,25px\);border:1px solid #35312b/);
  assert.match(storefront, /\.account-page\{padding-top:clamp\(22px,4vw,42px\)/);
  assert.match(storefront, /\.account-nav:focus-visible/);
});

test('storefront location indicators use a real accessible map marker SVG instead of the pin emoji', () => {
  assert.match(storefront, /class="shopmore-location-icon" viewBox="0 0 24 24"/);
  assert.match(storefront, /<circle cx="12" cy="10" r="2\.5"\/>/);
  assert.doesNotMatch(storefront, /📍/);
});
