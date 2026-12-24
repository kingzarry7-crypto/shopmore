const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');

test('storefront route loading uses the shared accessible skeleton shimmer', () => {
  assert.match(html, /function routeLoadingView\(routeName\)/);
  assert.match(html, /class="shopmore-route-loading shopmore-skeleton-route"/);
  assert.match(html, /shopmoreSkeletonLoaderMarkup\(messages\[routeName\]\)/);
  assert.doesNotMatch(html, /id="navigation-loading"|function setNavigationLoading|shopmore-navigation-loading/);
});

test('async route renders are guarded against stale completions', () => {
  assert.match(html, /var navigationRenderId=0/);
  assert.match(html, /var renderId=\+\+navigationRenderId/);
  assert.match(html, /navigationRenderId!==renderId/);
});

test('navigation loading is connected to route rendering without a global click overlay', () => {
  assert.match(html, /function render\(scroll\)/);
  assert.match(html, /if\(isAsyncRoute&&\(!productDataReady\|\|showShopSkeleton\)&&!preserveServerProductFallback&&\(route\.route!=="product"\|\|routeChanged\|\|!currentView\|\|!currentView\.querySelector\("\[data-variant-picker\]"\)\)\)/);
  assert.match(html, /routeLoadingView\(route\.route\)/);
  assert.doesNotMatch(html, /document\.addEventListener\(["']click["'][^;]*shopmore-navigation-loading/);
});

test("checkout is covered by the shared skeleton route loader before delivery settings resolve", () => {
    assert.match(html, /checkout:"Loading checkout…"/);
  assert.match(html, /isAsyncRoute=[^;]*route\.route==="checkout"/);
  assert.match(html, /route.route==="checkout"\?checkout\(\):track\(\)/);
});


test('Home and Account bottom navigation links are explicitly wired to the in-app router', () => {
  const bindStart = html.indexOf('function bind(){');
  const bindEnd = html.indexOf('function ', bindStart + 1);
  const bindSource = html.slice(bindStart, bindEnd > bindStart ? bindEnd : bindStart + 30000);
  assert.match(bindSource, /\.lux-mobile-nav a\[href\]/);
  assert.match(bindSource, /link\.onclick=function\(e\)/);
  assert.match(bindSource, /href!=="#\/"&&href!=="#\/account"/);
  assert.match(bindSource, /navigateHash\(href\)/);
});
