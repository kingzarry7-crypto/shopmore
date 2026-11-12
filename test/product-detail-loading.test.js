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


test('product links keep native navigation and eager product gallery images', () => {
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  assert.ok(html.includes('a[href^="/product/"]'));
  assert.match(html, /Product links use native same-origin navigation/);
  const nativeProductLinkLookup = String.raw`closest('a[href^="/product/"]')`;
  assert.ok(html.includes(nativeProductLinkLookup), "product tap handler should locate the native product anchor");
  assert.ok(html.includes('loading="eager" decoding="auto"'));
  assert.ok(!html.includes('style="display:contents"'));
});

test('homepage hero photos request JPEG explicitly and load eagerly for iOS Safari', () => {
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const hero = html.slice(html.indexOf('function home()'), html.indexOf('function shop()'));
  assert.equal((hero.match(/fm=jpg/g) || []).length, 3);
  assert.equal((hero.match(/loading="eager" decoding="auto"/g) || []).length, 3);
  assert.ok(!hero.includes('auto=format'));
});


test('assistant launcher has a visible fallback while its avatar image loads or fails', () => {
  const css = fs.readFileSync(path.join(root, 'support-chat.css'), 'utf8');
  assert.ok(css.includes('#shopmore-support-launch .sm-chat-launch-fallback'));
  assert.ok(css.includes('display:flex!important'));
  assert.ok(css.includes('#shopmore-support-launch.sm-chat-avatar-loaded .sm-chat-launch-fallback'));
});


test('service worker cache version advances for the product navigation and silver logo release', () => {
  const sw = fs.readFileSync(path.join(root, 'service-worker.js'), 'utf8');
  assert.ok(sw.includes('shopmore-pwa-v20-product-navigation-silver-logo'));
  assert.ok(sw.includes('/assets/shopmore-sm-silver.svg'));
  assert.ok(!sw.includes('shopmore-pwa-v19-ios-compatibility'));
});

test('ShopMore black and silver emblem is used in header and footer', () => {
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const logo = fs.readFileSync(path.join(root, 'assets', 'shopmore-sm-silver.svg'), 'utf8');
  assert.equal((html.match(/\/assets\/shopmore-sm-silver\.svg\?v=/g) || []).length, 2);
  assert.match(logo, /silver SM emblem/);
  assert.match(html, /Reliable black-and-silver ShopMore identity/);
});
