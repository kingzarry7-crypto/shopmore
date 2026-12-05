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
  assert.match(html, /setNavigationLoading\(isAsyncRoute&&!productDataReady\)/);
  assert.doesNotMatch(html, /document\.addEventListener\(["']click["'][^;]*shopmore-navigation-loading/);
});

test("checkout is covered by the shared zigzag route loader before delivery settings resolve", () => {
  assert.match(html, /checkout:"Loading checkout items and delivery fees…"/);
  assert.match(html, /isAsyncRoute=[^;]*route\.route==="checkout"/);
  assert.match(html, /route.route==="checkout"\?checkout\(\):track\(\)/);
});
