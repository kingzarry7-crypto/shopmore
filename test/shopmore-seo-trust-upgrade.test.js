const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');

test('clean product URLs are routed through the Cloudflare storefront shell', () => {
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const worker = fs.readFileSync(path.join(root, 'cloudflare/worker.mjs'), 'utf8');
  assert.match(html, /clean\[0\]==="product"/);
  assert.match(html, /href="\/product\//);
  assert.doesNotMatch(html, /href="#\/product\//);
  assert.match(worker, /const isAppRoute = !url\.pathname\.startsWith\('\/assets\/'\)/);
  // SPA routes must use the canonical root asset: Workers Static Assets
  // redirects /index.html to / under default HTML handling, which can loop
  // when the Worker rewrites / back to /index.html on every request.
  assert.match(worker, /const assetRequest = isAppRoute \? new Request\(new URL\('\/', url\.origin\), request\) : request;/);
  assert.match(worker, /env\.ASSETS\.fetch\(assetRequest\)/);
  assert.doesNotMatch(worker, /new URL\('\/index\.html', url\.origin\)/);
});

test('ShopMore publishes a dynamic product sitemap and crawler rules', () => {
  const worker = fs.readFileSync(path.join(root, 'cloudflare/worker.mjs'), 'utf8');
  const robots = fs.readFileSync(path.join(root, 'robots.txt'), 'utf8');
  assert.match(worker, /url\.pathname === '\/sitemap\.xml'/);
  assert.match(worker, /\/api\/products/);
  assert.match(worker, /\/product\/.*encodeURIComponent/);
  assert.match(robots, /Sitemap: https:\/\/shopmore\.best\/sitemap\.xml/);
  assert.match(robots, /Disallow: \/api\//);
});

test('product pages publish canonical metadata and Product structured data', () => {
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const worker = fs.readFileSync(path.join(root, 'cloudflare/worker.mjs'), 'utf8');
  assert.match(html, /function syncShopMoreSEO\(\)/);
  assert.match(html, /rel="canonical"/);
  assert.match(html, /"@type":"Product"/);
  assert.match(html, /priceCurrency:"NGN"/);
  assert.match(worker, /async function injectProductDetailMetadata\(response, request, env\)/);
  assert.match(worker, /priceCurrency: 'NGN'/);
  assert.match(worker, /shopmore-product-jsonld/);
  assert.match(worker, /injectProductDetailMetadata\(routeMetadataResponse, request, env\)/);
  assert.match(worker, /Keep product metadata consistent when the Worker serves the repository fallback/);
  assert.match(worker, /return injectProductDetailMetadata\(routeMetadataResponse, request, env\);/);
  assert.ok(worker.includes(".on('div#app'"));
  assert.ok(worker.includes('data-shopmore-seo-fallback="true"'));
  // Keep server-rendered product content and metadata until the matching
  // product has loaded in the browser catalogue.
  assert.ok(html.includes('var serverProductFallback=route.route==="product"'));
  assert.ok(html.includes('if(!keepServerProductFallback)currentView.innerHTML=view'));
  assert.ok(html.includes('function syncShopMoreSEO(){if(route.route==="product"&&(!productsLoaded||!products.some'));
});

test('Cloudflare injects the cache-busted product stylesheet into storefront HTML', () => {
  const worker = fs.readFileSync(path.join(root, 'cloudflare/worker.mjs'), 'utf8');
  assert.match(worker, /async function injectProductDetailStyles\(response\)/);
  assert.match(worker, /product-detail\.css\?v=20261117-product-detail-white-text/);
  assert.match(worker, /injectProductDetailStyles\(await env\.ASSETS\.fetch\(assetRequest\)\)/);
  assert.match(worker, /injectProductDetailStyles\(await env\.ASSETS\.fetch\(request\)\)/);
});

test('privacy and terms pages ship with the Cloudflare static assets', () => {
  const build = fs.readFileSync(path.join(root, 'scripts/build-cloudflare.js'), 'utf8');
  assert.ok(fs.existsSync(path.join(root, 'privacy.html')));
  assert.ok(fs.existsSync(path.join(root, 'terms.html')));
  assert.ok(fs.existsSync(path.join(root, 'robots.txt')));
  assert.match(build, /'robots\.txt', 'privacy\.html', 'terms\.html'/);
});

test('analytics are opt-in through validated server environment IDs', () => {
  const config = fs.readFileSync(path.join(root, 'api/config.js'), 'utf8');
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  assert.match(config, /GA4_MEASUREMENT_ID/);
  assert.match(config, /META_PIXEL_ID/);
  assert.match(html, /initializeShopMoreAnalytics\(c\)/);
  assert.match(html, /"page_view"/);
  assert.match(html, /"view_item"/);
  assert.match(html, /"add_to_cart"/);
});


test('clean public shop links preserve query filters and trust pages stay noindex', () => {
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const privacy = fs.readFileSync(path.join(root, 'privacy.html'), 'utf8');
  const terms = fs.readFileSync(path.join(root, 'terms.html'), 'utf8');
  const shipping = fs.readFileSync(path.join(root, 'shipping.html'), 'utf8');
  const worker = fs.readFileSync(path.join(root, 'cloudflare/worker.mjs'), 'utf8');
  assert.equal(html.includes('href="#/shop'), false);
  assert.equal(html.includes("href='#/shop"), false);
  assert.equal(html.includes('href="#/product/'), false);
  assert.ok(html.includes('cleanQuery=new URLSearchParams(location.search||"")'));
  assert.ok(privacy.includes('name="robots" content="noindex,nofollow"'));
  assert.ok(terms.includes('name="robots" content="noindex,nofollow"'));
  assert.ok(shipping.includes('name="robots" content="noindex,nofollow"'));
  assert.ok(worker.includes("const isNoindexTrustPage = isTrustPage || url.pathname === '/returns' || url.pathname === '/contact'"));
  assert.ok(worker.includes('async function injectTrustPageNoindex(response)'));
  assert.ok(privacy.includes('href="https://shopmore.best/privacy"'));
  assert.ok(terms.includes('href="https://shopmore.best/terms"'));
  assert.ok(worker.includes("headers.set('X-Robots-Tag', 'noindex, nofollow')"));
});


test('sitemap excludes noindex trust pages and private application routes', () => {
  const worker = fs.readFileSync(path.join(root, 'cloudflare/worker.mjs'), 'utf8');
  const sitemapStart = worker.indexOf('const urls = [');
  const sitemapEnd = worker.indexOf('];', sitemapStart);
  const staticUrls = worker.slice(sitemapStart, sitemapEnd);
  assert.ok(staticUrls.includes('https://shopmore.best/'));
  assert.ok(staticUrls.includes('https://shopmore.best/shop'));
  for (const forbidden of ['/privacy', '/terms', '/cart', '/checkout', '/admin']) {
    assert.equal(staticUrls.includes(forbidden), false);
  }
  assert.match(worker, /\/product\/.*encodeURIComponent/);
});
