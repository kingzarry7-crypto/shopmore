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
  assert.match(html, /if\(!productsLoaded\)return '<div class="container page shopmore-product-loading"/);
  assert.match(html, /if\(productsLoadError\)return '<div class="container empty shopmore-product-error"/);
  assert.match(html, /data-retry-products/);
  assert.match(html, /options:normalizeProductChoices\(p\.options\),colors:normalizeProductChoices\(p\.colors\)/);
});

test('product links use native clean-URL navigation and eager product gallery images', () => {
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  assert.ok(html.split('href="/product/').length - 1 >= 5);
  assert.match(html, /if\(clean\[0\]==="product"\)return\{route:"product",slug:safeDecodeRoutePart\(clean\.slice\(1\)\.join\("\/"\)\)\}/);
  assert.ok(!html.includes('a[href^="/product/"]'));
  assert.ok(!html.includes('href="#/product/'));
  assert.ok(!html.includes('On iOS WebKit'));
  assert.ok(html.includes('loading="eager" decoding="auto"'));
  assert.ok(!html.includes('style="display:contents"'));
});

test('header and footer logo images show an SM fallback if the original emblem fails to load', () => {
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const css = fs.readFileSync(path.join(root, 'assets', 'premium.css'), 'utf8');
  assert.ok(html.includes('header-logo-wrap'));
  assert.ok(html.includes('footer-logo-wrap'));
  assert.ok(html.includes('shopmore-logo-fallback'));
  assert.ok(html.includes('classList.add(&quot;is-missing&quot;)'));
  assert.ok(css.includes('.header-logo-wrap.is-missing .shopmore-logo-fallback'));
  assert.ok(css.includes('.footer-logo-wrap.is-missing .shopmore-logo-fallback'));
  assert.ok(css.includes('.header-logo-symbol[hidden]'));
  assert.ok(css.includes('.footer-logo-symbol[hidden]'));
});
;

test('gadget spotlight image failures fall back to each slide original image instead of reusing one product photo', () => {
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const heroStart = html.indexOf('function gadgetAdvertisingHeroMarkup(source)');
  const heroEnd = html.indexOf('\nfunction legacyHeroMarkup', heroStart);
  const hero = html.slice(heroStart, heroEnd);
  assert.match(hero, /originalImage=p\.image\|\|p\.image_url/);
  assert.match(hero, /data-fallback-src=/);
  assert.match(hero, /this\.src=this\.dataset\.fallbackSrc/);
  assert.match(hero, /this\.dataset\.fallbackTried/);
  assert.match(hero, /image:image,originalImage:originalImage/);
});

test('gadget hero prioritizes its lead image and defers the remaining campaign images', () => {
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const heroStart = html.indexOf('function gadgetAdvertisingHeroMarkup(source)');
  const heroEnd = html.indexOf('\nfunction home()', heroStart);
  assert.ok(heroStart >= 0 && heroEnd > heroStart, 'gadget hero renderer exists');
  const hero = html.slice(heroStart, heroEnd);
  assert.match(hero, /index===0\?'fetchpriority="high"':'loading="lazy"'/);
  assert.match(hero, /decoding="async"/);
  assert.match(hero, /image:'https:\/\/images\.unsplash\.com/);
  assert.match(hero, /item\.image=gadgetSpotlightImageUrl\(item\.image\)/);
  assert.match(hero, /originalImage=p\.image\|\|p\.image_url/);
  assert.match(hero, /data-fallback-src=/);
  assert.match(hero, /item\.image=gadgetSpotlightImageUrl\(item\.image\)/);
  assert.match(hero, /rows\.slice\(0,3\)/);
  assert.match(hero, /fallbacks\.forEach\(function\(item\)\{if\(slides\.length<3\)slides\.push\(item\)\}/);
});

test('product WhatsApp order opens WhatsApp directly with text details and no product images', () => {
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  assert.match(html, /data-whatsapp-order="'\+p\.id\+/);
  assert.match(html, /document\.querySelectorAll\("\[data-whatsapp-order\]"\)/);
  const start = html.indexOf('document.querySelectorAll("[data-whatsapp-order]")');
  const end = html.indexOf('/* Buy Now uses history.pushState', start);
  const handler = html.slice(start, end);
  assert.match(handler, /Product: "\+product\.title/);
  assert.match(handler, /Price: "\+money\(price\)/);
  assert.match(handler, /Quantity: "\+quantity/);
  assert.match(handler, /Product link: "\+productUrl/);
  assert.match(handler, /wa\.me\/2349034832649\?text=/);
  assert.match(handler, /window\.location\.href=waUrl/);
  assert.doesNotMatch(handler, /product\.images|product\.image_url|product\.image|Product photos|navigator\.share|navigator\.canShare|await fetch\(/);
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
  assert.match(sw, /shopmore-pwa-v\d+-view-all-products-shimmer/);
  assert.match(sw, /fetch\(request\)\.then\(async response =>/);
  assert.match(sw, /await caches\.match\("\/"\)/);
  assert.ok(sw.includes('cache.put(cacheKey, copy)'));
});

test('ShopMore original gold and teal emblem is used in header and footer', () => {
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const logo = fs.readFileSync(path.join(root, 'assets', 'shopmore-owner-logo.png'));
  assert.ok(html.includes('/assets/shopmore-owner-logo.png?v=20261207-owner-logo'), 'header and footer use the uploaded owner logo');
  assert.match(html, /class="header-logo-symbol" src="\/assets\/shopmore-owner-logo\.png\?v=20261207-owner-logo"/);
  const footerLogo = html.indexOf('<div class="shopmore-footer-brand-lockup">');
  const footerCopyright = html.indexOf("© '+new Date().getFullYear()+' ShopMore");
  assert.ok(footerLogo >= 0 && footerCopyright > footerLogo, 'ShopMore logo lockup must appear above the copyright text');
  assert.deepEqual(logo.subarray(0, 8), Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  assert.ok(logo.length > 5000, 'owner-supplied logo image is present and non-empty');
  assert.ok(html.includes('/assets/shopmore-owner-logo.png'), 'all storefront logo placements use the owner-supplied image');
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


test('supplier product descriptions render sanitized rich text instead of escaped HTML source', () => {
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const css = fs.readFileSync(path.join(root, 'assets', 'product-detail.css'), 'utf8');
  assert.match(html, /function sanitizeProductDescriptionHtml\(input\)/);
  assert.match(html, /function productDescriptionPlainText\(input\)/);
  assert.match(html, /var descriptionText=productDescriptionPlainText\(fullDescription\)/);
  assert.match(html, /var descriptionRichHtml=sanitizeProductDescriptionHtml\(fullDescription\)/);
  assert.doesNotMatch(html, /esc\(fullDescription\)/);
  assert.match(html, /product-description-full/);
  assert.match(css, /\.product-description-full img[\s\S]*?max-width:100%[\s\S]*?height:auto/);
  assert.match(html, /url\.protocol!==\"https:\"/);
});


test('WhatsApp support panel action stays white with black text and the official WhatsApp mark', () => {
  const css = fs.readFileSync(path.join(root, 'support-chat.css'), 'utf8');
  const js = fs.readFileSync(path.join(root, 'support-chat.js'), 'utf8');
  assert.match(css, /#shopmore-support-panel[\s\S]*?background:#fff/);
  assert.match(css, /#shopmore-support-root #sm-chat-whatsapp[\s\S]*?background:#fff!important[\s\S]*?color:#111827!important/);
  assert.match(js, /id="sm-chat-whatsapp"[\s\S]*?fill="#25D366"/);
  assert.match(js, /fill="#fff"/);
  assert.match(js, /id="sm-chat-whatsapp"><span class="sm-chat-whatsapp-icon"/);
});
