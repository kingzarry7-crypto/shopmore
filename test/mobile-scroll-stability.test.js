const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const storefront = fs.readFileSync(path.join(__dirname, '../index.html'), 'utf8');
const premium = fs.readFileSync(path.join(__dirname, '../assets/premium.css'), 'utf8');

test('mobile pages use natural content height without viewport filler or forced footer spacing', () => {
  assert.doesNotMatch(storefront, /#view\{min-height:45vh\}/);
  assert.doesNotMatch(storefront, /shopmore-route-loading[^}]*min-height:38vh/);
  assert.doesNotMatch(premium, /Mobile page-shell repair/);
  assert.doesNotMatch(premium, /min-height:\s*45vh\s*!important/);
  assert.doesNotMatch(premium, /padding:\s*0 0 calc\(64px \+ env\(safe-area-inset-bottom\)\)/);
  assert.doesNotMatch(premium, /margin:\s*auto 0 0\s*!important/);
  assert.match(storefront, /#app\{display:flex;flex:0 0 auto;flex-direction:column;min-width:0;width:100%;max-width:100%;margin:0;padding:0\}/);
  assert.match(storefront, /#app\{padding-bottom:0!important\}\.lux-footer\{padding-bottom:calc\(18px \+ var\(--nav-h\) \+ env\(safe-area-inset-bottom, 0px\)\)!important\}/);
  assert.doesNotMatch(premium, /#app\{min-height:0!important;height:auto!important;padding-bottom:0!important/);
});

test('route changes replace only the page view and preserve the existing header, footer, and navigation', () => {
  // Normal route changes continue to update only the inner view; product
  // SEO fallback markup is retained until its matching catalogue item loads.
  assert.match(storefront, /if\(currentView\)\{if\(!keepServerProductFallback\)currentView\.innerHTML=view;\}else if\(appRoot\)appRoot\.innerHTML=shell\(view\)/);
  assert.match(storefront, /if\(currentView\)currentView\.innerHTML=loadingView;else if\(appRoot\)appRoot\.innerHTML=shell\(loadingView\)/);
  assert.doesNotMatch(storefront, /document\.getElementById\("app"\)\.innerHTML=shell\(view\)/);
});

test('scroll restoration preserves the prior viewport position without relocating to duplicate tap selectors', () => {
  const start = storefront.indexOf('function restoreShopMoreViewport(');
  const end = storefront.indexOf('function bindFooterNavVisibility()', start);
  assert.notEqual(start, -1);
  assert.notEqual(end, -1);
  const restore = storefront.slice(start, end);
  assert.match(restore, /var restoreY=tap&&Number\.isFinite\(tap\.scrollY\)\?tap\.scrollY:previousY/);
  assert.match(restore, /window\.scrollTo\(\{top:Math\.max\(0,restoreY\),left:0,behavior:"auto"\}\)/);
  assert.doesNotMatch(restore, /getBoundingClientRect|querySelectorAll|tap\.key|tap\.href/);
  assert.match(restore, /requestAnimationFrame\(function\(\)\{requestAnimationFrame\(/);
});

test('checkout disables native scroll anchoring so validation and payment updates cannot move the viewport', () => {
  assert.match(premium, /html:has\(\.checkout-page\),body:has\(\.checkout-page\)\{scroll-behavior:auto!important;overflow-anchor:none!important\}/);
  assert.match(premium, /html\.shopmore-checkout-route,body\.shopmore-checkout-route\{overflow-anchor:none!important\}/);
});

test('checkout scroll anchoring stays disabled after final CSS and inline route overrides', () => {
  const checkoutRules = premium.slice(premium.lastIndexOf('/* Keep mobile taps and cart mutations anchored'));
  assert.ok(checkoutRules.includes('#app .checkout-page,#app .checkout-layout,#app .checkout-card,#app .checkout-summary-card{overflow-anchor:none!important}'));
  assert.ok(checkoutRules.includes('html.shopmore-checkout-route,body.shopmore-checkout-route{overflow-anchor:none!important}'));
  assert.doesNotMatch(checkoutRules, /#app \.checkout-page[^}]*overflow-anchor:auto!important/);
  assert.ok(storefront.includes('var checkoutRoute=route&&route.route==="checkout";document.body.style.overflowAnchor=checkoutRoute?"none":"auto";document.documentElement.style.overflowAnchor=checkoutRoute?"none":"auto"'));
});

test('fixed mobile navigation remains fixed and retains device safe-area padding', () => {
  assert.match(storefront, /class="lux-mobile-nav"/);
  assert.match(storefront, /\.lux-mobile-nav\{[^}]*position:fixed/);
  assert.match(storefront, /height:var\(--nav-h\);min-height:calc\(var\(--nav-h\) \+ env\(safe-area-inset-bottom,0px\)\)/);
  assert.match(storefront, /padding:7px 8px env\(safe-area-inset-bottom,0px\)/);
});

test('native document scrolling is not replaced with a nested app scroller', () => {
  assert.match(premium, /html,body\{[\\s\\S]*?overscroll-behavior-y:auto!important/);
  assert.doesNotMatch(premium, /html,body\{[^}]*overflow-y:hidden/);
});


test('mobile vertical scrolling cannot expose oversized horizontal side gutters', () => {
  const horizontalGuard = premium.slice(premium.lastIndexOf('/* Prevent horizontal rubber-band movement'));
  assert.ok(horizontalGuard.includes('overflow-x:clip!important'));
  assert.ok(horizontalGuard.includes('overscroll-behavior-x:none!important'));
  assert.ok(horizontalGuard.includes('touch-action:pan-y pinch-zoom!important'));
  assert.match(horizontalGuard, /#app,#app>\#view,#view\{[\s\S]*?width:100%!important;[\s\S]*?max-width:100%!important;[\s\S]*?min-width:0!important/);
  assert.doesNotMatch(horizontalGuard, /overflow-y:hidden/);
});\n\ntest('discovery navigation hides the previous page behind a visible loading state until the category view is ready', () => {\n  assert.match(storefront, /id="navigation-loading"[\\s\\S]*?shopmore-navigation-label">Loading your discoveries/);\n  assert.match(storefront, /function setNavigationLoading\\(isLoading\\)[\\s\\S]*?loader\\.hidden=!isLoading/);\n  assert.match(storefront, /shopmore-discovery-navigation-loading-v1/);\n  const loadingStyles = storefront.slice(storefront.indexOf('id="shopmore-discovery-navigation-loading-v1"'));\n  assert.match(loadingStyles, /\\.shopmore-navigation-loading\\{[\\s\\S]*?background:rgba\\(255,255,255,\\.97\\)!important/);\n  assert.match(loadingStyles, /\\.shopmore-navigation-loading-card\\{[\\s\\S]*?background:#fff!important/);\n  assert.match(loadingStyles, /\\.shopmore-navigation-label\\{display:block!important/);\n  assert.match(storefront, /route\\.route==="categories"\\?\\(productDataReady\\?Promise\\.resolve\\(categoriesPage\\(\\)\\):loadProducts\\(\\)\\.then\\(categoriesPage\\)\\)/);\n});\n