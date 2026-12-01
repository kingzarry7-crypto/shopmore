const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const root = path.resolve(__dirname, '..');

test('product choice fields are normalized before product detail rendering', () => {
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const match = html.match(/function normalizeProductChoices\(value\)\{[\s\S]*?\nfunction loadProducts\(/);
  assert.ok(match, 'product choice normalizer should exist before loadProducts');
  const source = match[0].replace(/\nfunction loadProducts\($/, '');
  const normalize = vm.runInNewContext(source + '\nnormalizeProductChoices');
  assert.deepEqual(Array.from(normalize(['S', 'M', 12, null])), ['S', 'M', '12']);
  assert.deepEqual(Array.from(normalize('["S","M"]')), ['S', 'M']);
  assert.deepEqual(Array.from(normalize('Small, Medium, Large')), ['Small', 'Medium', 'Large']);
  assert.deepEqual(Array.from(normalize(null)), []);
});

test('direct product routes wait for the product feed and offer a retry after a feed failure', () => {
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  assert.match(html, /productsLoaded=false/);
  assert.match(html, /if\(!productsLoaded\)return '<div class="container empty shopmore-product-loading"/);
  assert.match(html, /if\(productsLoadError\)return '<div class="container empty shopmore-product-error"/);
  assert.match(html, /data-retry-products/);
  assert.match(html, /options:normalizeProductChoices\(p\.options\),colors:normalizeProductChoices\(p\.colors\)/);
});

test('product links use clean iOS WebKit routing and eager product gallery images', () => {
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  assert.ok(html.includes('a[href^="/product/"]'));
  assert.match(html, /On iOS WebKit/);
  assert.match(html, /var isIOSWebKit=/);
  assert.ok(html.includes('var isIOSHomeScreen=!!navigator.standalone'));
  assert.ok(html.includes('var standaloneRoute="#/product/"+match[1]'));
  assert.ok(html.includes('history.pushState({shopMoreRoute:"product"},"",standaloneRoute)'),
    "iOS Home Screen product taps should stay inside the installed app hash router");
  assert.ok(html.includes('history.pushState({shopMoreRoute:"product"},"",href)'),
    "iOS Safari product taps should retain the clean product URL");
  const nativeProductLinkLookup = "closest('a[href^=\"/product/\"]')";
  assert.ok(html.includes(nativeProductLinkLookup), "product tap handler should locate the native product anchor");
  assert.ok(html.includes('loading="eager" decoding="auto"'));
  assert.ok(!html.includes('style="display:contents"'));
});

test('homepage hero photos request JPEG explicitly and load eagerly for iOS Safari', () => {
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const hero = html.slice(html.indexOf('function home()'), html.indexOf('function shop()'));
  assert.equal((hero.match(/fm=jpg/g) || []).length, 6, 'all six homepage hero slides should request explicit JPEG images');
  assert.equal((hero.match(/loading="eager" decoding="auto"/g) || []).length, 3);
  assert.ok(!hero.includes('auto=format'));
});

test('assistant launcher has an iOS-safe visible fallback while its avatar image loads or fails', () => {
  const css = fs.readFileSync(path.join(root, 'support-chat.css'), 'utf8');
  assert.ok(css.includes('#shopmore-support-launch .sm-chat-launch-fallback'));
  assert.ok(css.includes('display:flex!important'));
  assert.ok(css.includes('#shopmore-support-launch.sm-chat-avatar-loaded .sm-chat-launch-fallback'));
  assert.ok(css.includes('z-index:2147483000!important'));
  assert.ok(css.includes('@supports (-webkit-touch-callout:none)'));
});

test('service worker is valid JavaScript and uses a fresh Account navigation route-recovery cache', () => {
  const sw = fs.readFileSync(path.join(root, 'service-worker.js'), 'utf8');
  assert.doesNotThrow(() => new vm.Script(sw), 'service worker must parse before browser installation');
  assert.ok(sw.includes('shopmore-pwa-v25-account-bottom-nav'));
  assert.match(sw, /fetch\(request\)\.then\(async response =>/);
  assert.match(sw, /await caches\.match\("\/"\)/);
  assert.ok(sw.includes('cache.put(cacheKey, copy)'));
});

test('ShopMore original gold and teal emblem is used in header and footer', () => {
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const logo = fs.readFileSync(path.join(root, 'assets', 'shop-more-mark.svg'), 'utf8');
  assert.equal(html.split('/assets/shop-more-mark.svg?v=20261112-original-gold-teal1').length - 1, 3);
  assert.match(logo, /gold and teal SM emblem/);
  assert.match(logo, /#0b4055/);
  assert.match(html, /Reliable original gold-and-teal ShopMore identity/);
});

test('assistant launcher supports touch dragging without pointer capture', () => {
  const js = fs.readFileSync(path.join(root, 'support-chat.js'), 'utf8');
  const css = fs.readFileSync(path.join(root, 'support-chat.css'), 'utf8');
  assert.match(js, /launch\.addEventListener\('pointerdown'/);
  assert.match(js, /window\.addEventListener\('pointermove'/);
  assert.match(js, /window\.addEventListener\('pointerup'/);
  assert.doesNotMatch(js, /setPointerCapture/);
  assert.match(css, /touch-action:none!important/);
});
