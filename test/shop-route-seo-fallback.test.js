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
  assert.match(worker, /element\.setInnerContent\(catalogueHtml, \{ html: true \}\)/);
});

test('shop hydration preserves the server listing until the catalogue is loaded', () => {
  assert.match(storefront, /serverShopFallback=route\.route==="shop"/);
  assert.match(storefront, /if\(serverShopFallback&&!currentView\)/);
  assert.match(storefront, /var showShopSkeleton=route\.route==="shop"&&\(!productDataReady\|\|routeChanged\)/);
  assert.match(storefront, /route\.route==="shop"\?\(productDataReady\?new Promise\(function\(resolve\)\{setTimeout\(function\(\)\{resolve\(shop\(\)\)\},320\)\}\):loadProducts\(\)\.then\(function\(\)\{return new Promise\(function\(resolve\)\{setTimeout\(function\(\)\{resolve\(shop\(\)\)\},320\)\}\)\}\)\)/);
});

test('homepage returns real product names, NGN prices and crawlable product links before hydration', () => {
  assert.match(worker, /const isHomeRoute = url\.pathname === '\/' \|\| url\.pathname === '\/index\.html'/);
  assert.match(worker, /new URL\('\/api\/products', origin\)/);
  assert.match(worker, /data-shopmore-home-catalogue=/);
  assert.match(worker, /price\.toLocaleString\('en-NG'/);
  assert.match(worker, /href="\/product\/' \+ encodeURIComponent\(slug\)/);
  assert.match(worker, /shopmore-catalogue-jsonld/);
  assert.match(worker, /'@type': 'ItemList'/);
  assert.match(worker, /element\.setInnerContent\(catalogueHtml, \{ html: true \}\)/);
  assert.match(worker, /shopmore-crawlable-catalogue-styles/);
});


test('View All Products uses only the shared skeleton shimmer and has no legacy navigation overlay', () => {
  assert.match(storefront, /shop:"Loading all products…"/);
  assert.match(storefront, /var showShopSkeleton=route\.route==="shop"&&\(!productDataReady\|\|routeChanged\)/);
  assert.match(storefront, /route\.route==="shop"\?\(productDataReady\?new Promise\(function\(resolve\)\{setTimeout\(function\(\)\{resolve\(shop\(\)\)\},320\)\}\):loadProducts\(\)\.then\(function\(\)\{return new Promise\(function\(resolve\)\{setTimeout\(function\(\)\{resolve\(shop\(\)\)\},320\)\}\)\}\)\)/);
  assert.match(storefront, /shopmore-route-loading shopmore-skeleton-route/);
  assert.match(storefront, /shopmore-skeleton-loading/);
  assert.doesNotMatch(storefront, /id="navigation-loading"|function setNavigationLoading|setNavigationLoading\(/);
  assert.doesNotMatch(storefront, /shopmore-navigation-loading|shopmore-navigation-skeleton/);
});
