const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const css = fs.readFileSync(path.join(root, 'assets/premium.css'), 'utf8');
const worker = fs.readFileSync(path.join(root, 'service-worker.js'), 'utf8');

test('Android receives a dedicated mobile hero and visible two-column product grid', () => {
  assert.match(html, /classList\.add\("shopmore-android"\)/);
  assert.match(css, /html\.shopmore-android #app #view \.hero-photo\s*\{[^}]*display:block!important/);
  assert.match(css, /html\.shopmore-android #app #view \.lux-section \.products\s*\{[^}]*display:grid!important;grid-template-columns:repeat\(2,minmax\(0,1fr\)\)!important/);
  assert.match(css, /html\.shopmore-android #app \.lux-categories\{display:none!important\}/);
});

test('product API failures are retried and shown with a working retry control instead of a blank homepage', () => {
  assert.match(html, /function loadProducts\(\)\{if\(productLoadPromise\)return productLoadPromise/);
  assert.match(html, /attempt<2/);
  assert.match(html, /data-retry-products/);
  assert.match(html, /We couldn’t load the products just now/);
});

test('customer account details remain available when order or wishlist data cannot load', () => {
  const start = html.indexOf('function account(){');
  const end = html.indexOf('\nfunction openSettingsPanel(', start);
  assert.ok(start >= 0 && end > start);
  const account = html.slice(start, end);
  assert.match(html, /api\("\/api\/orders",undefined,"GET"\)\.catch/);
  assert.match(html, /syncWishlistToAccount\(\)\.catch/);
  assert.match(html, /id="account-details"/);
  assert.match(html, /id="account-details-form"/);
});

test('account section buttons scroll to their profile sections and existing sessions hydrate before initial render', () => {
  assert.match(html, /target\.scrollIntoView\(\{behavior:"smooth",block:"start"\}\)/);
  assert.match(html, /return sb\.auth\.getSession\(\)\.then\(function\(result\)/);
});

test('Android assistant launcher remains above the fixed bottom navigation', () => {
  assert.match(css, /html\.shopmore-android #shopmore-support-root\{[\s\S]*?z-index:1000000!important/);
  assert.match(css, /html\.shopmore-android #shopmore-support-launch\{display:grid!important/);
});

test('PWA app-shell cache is invalidated for the Account bottom navigation and route recovery release', () => {
  assert.match(worker, /shopmore-pwa-v\d+-view-all-products-shimmer/);
});
