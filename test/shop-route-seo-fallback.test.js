const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const worker = fs.readFileSync(path.join(__dirname, '..', 'cloudflare', 'worker.mjs'), 'utf8');
const storefront = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');

test('Cloudflare renders a crawler-visible product listing for the /shop route', () => {
  assert.match(worker, /async function injectHomepageMetadata\(response, request, env\)/);
  assert.match(worker, /new URL\('\/api\/products', origin\)/);
  assert.match(worker, /data-shopmore-shop-fallback/);
  assert.match(worker, /shopmore-seo-shop-grid/);
  assert.match(worker, /element\.setInnerContent\(shopFallbackHtml, \{ html: true \}\)/);
});

test('shop hydration preserves the server listing until the catalogue is loaded', () => {
  assert.match(storefront, /preserveServerShopFallback=route\.route==="shop"[^;]*&&!productsLoaded/);
  assert.match(storefront, /route\.route==="shop"\?\(preserveServerShopFallback\?currentView\.innerHTML:shop\(\)\)/);
});
