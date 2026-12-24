const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');

test('storefront has an accessible, initially hidden Shop More navigation loader', () => {
  assert.match(html, /class=["'][^"']*shopmore-navigation-loading[^"']*["']/);
  assert.match(html, /role=["']status["']/);
  assert.match(html, /aria-live=["']polite["']/);
  assert.match(html, /prefers-reduced-motion/);
});

test('async route renders are guarded against stale completions', () => {
  assert.match(html, /function setNavigationLoading\(/);
  assert.match(html, /navigationRenderId/);
  assert.match(html, /navigationRenderId\s*!==\s*renderId/);
  assert.match(html, /setNavigationLoading\(false\)/);
});

test('navigation loader is connected to route rendering, not global click interception', () => {
  assert.match(html, /function render\(scroll\)/);
    assert.match(html, /setNavigationLoading\\(routeChanged\\|\\|\\(isAsyncRoute&&!productDataReady\\)\\)/);\n  assert.doesNotMatch(html, /document\.addEventListener\(["']click["'][^;]*shopmore-navigation-loading/);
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
