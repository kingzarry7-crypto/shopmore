'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');

test('homepage product requests have a bounded timeout and keep the existing retry/cache fallback', () => {
  const html = read('index.html');
  assert.match(html, /new AbortController\\(\\)/);
  assert.match(html, /setTimeout\\(function\\(\\)\\{controller\\.abort\\(\\)\\},10000\\)/);
  assert.match(html, /if\\(attempt<2\\)/);
  assert.match(html, /readCachedProducts\\(\\)/);
  assert.match(html, /shopmore_product_catalog_cache_v1/);
});

test('public product catalogue responses use short shared caching with stale revalidation', () => {
  const api = read('api/products.js');
  assert.match(api, /public, max-age=15, s-maxage=30, stale-while-revalidate=120/);
  assert.match(api, /active=eq\\.true/);
});

test('footer Help section contains only one Shipping information link', () => {
  const html = read('index.html');
  const start = html.indexOf('<h4><span class="footer-heading-icon" aria-hidden="true">♡</span>Help</h4>');
  const end = html.indexOf('</div></div><div class="footer-bottom"', start);
  assert.ok(start >= 0 && end > start, 'footer Help section should exist');
  const help = html.slice(start, end);
  assert.equal((help.match(/Shipping information/g) || []).length, 1);
});

test('navigation loader keeps its visual shell hidden without leaking placeholder copy into the DOM', () => {
  const html = read('index.html');
  assert.match(html, /<div id="navigation-loading"[^>]*aria-hidden="true" hidden>/);
  assert.match(html, /<span class="shopmore-navigation-label" aria-hidden="true"><\\/span>/);
  assert.doesNotMatch(html, /<span class="shopmore-navigation-label">Loading your discoveries/);
  assert.match(html, /<div id="modal-root" class="modal-root" hidden><\\/div>/);
});

test('product pages show the verified Owerri pickup location and available Flutterwave methods', () => {
  const html = read('index.html');
  assert.match(html, /PICKUP AVAILABLE IN OWERRI/);
  assert.match(html, /Shop 20, Egbu\\/Naze Road, opposite Gold Hotel Exclusive, before Kendesmond Plaza, Owerri North, Imo State/);
  assert.match(html, /Flutterwave secure checkout/);
  assert.match(html, /ATM \\/ debit card/);
  assert.match(html, /Bank transfer/);
  assert.ok(html.includes('href="#/flash-sale" class="shopmore-flash-feature-link"'));
  assert.match(html, /var wa="https:\\/\\/wa\\.me\\/2349121392118/);
});

test('foreign carrier-template paragraphs are removed from customer-facing product descriptions', () => {
  const html = read('index.html');
  assert.match(html, /querySelectorAll\\('p,li'\\)/);
  assert.match(html, /USPS\\|FedEx\\|UPS/);
  assert.match(html, /For Nigeria, delivery options and estimated timing are shown on this product page and confirmed at checkout/);
});

test('customer reviews remain displayed on product pages and are verified server-side', () => {
  const html = read('index.html');
  const api = read('api/reviews.js');
  assert.match(html, /id="product-reviews"/);
  assert.match(html, /Customer reviews/);
  assert.match(html, /Order on WhatsApp/);
  assert.match(api, /verified_purchase: review\\.verified_purchase === true \\? true : false/);
  assert.match(api, /payment_status=eq\\.paid/);
});
