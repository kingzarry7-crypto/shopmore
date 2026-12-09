'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');

test('homepage product requests have a bounded timeout and keep the existing retry/cache fallback', () => {
  const html = read('index.html');
  assert.ok(html.includes('new AbortController()'));
  assert.ok(html.includes('setTimeout(function(){controller.abort()},10000)'));
  assert.ok(html.includes('if(attempt<2)'));
  assert.ok(html.includes('readCachedProducts()'));
  assert.ok(html.includes('shopmore_product_catalog_cache_v1'));
});

test('public product catalogue responses use short shared caching with stale revalidation', () => {
  const api = read('api/products.js');
  assert.ok(api.includes('public, max-age=15, s-maxage=30, stale-while-revalidate=120'));
  assert.ok(api.includes('active=eq.true'));
});

test('footer policy links are kept in Company and removed from the Help section', () => {
  const html = read('index.html');
  const footerStart = html.indexOf('<footer class="lux-footer">');
  const footerEnd = html.indexOf('</footer>', footerStart);
  assert.ok(footerStart >= 0 && footerEnd > footerStart, 'footer should exist');
  const footer = html.slice(footerStart, footerEnd);
  const helpStart = footer.indexOf('<h4><span class="footer-heading-icon" aria-hidden="true"><svg class="footer-icon-heart"');
  const help = footer.slice(helpStart);
  assert.ok(helpStart >= 0, 'footer Help section should exist');
  assert.equal((help.match(/Shipping information/g) || []).length, 0);
  assert.equal((help.match(/Returns &amp; refunds/g) || []).length, 0);
  assert.equal((help.match(/Privacy policy/g) || []).length, 0);
  assert.equal((help.match(/Terms of service/g) || []).length, 0);
  assert.equal((help.match(/Contact us/g) || []).length, 0);
  for (const href of ['/shipping', '#/returns', '/privacy', '/terms', '#/contact']) {
    assert.equal((footer.match(new RegExp('href="' + href.replace(/[.*+?^\$\{\}()|[\\]\\\\]/g, '\\\\test('footer Help section contains only one Shipping information link', () => {
  const html = read('index.html');
  const start = html.indexOf('<h4><span class="footer-heading-icon" aria-hidden="true"><svg class="footer-icon-heart"');
  const end = html.indexOf('</div></div><div class="footer-bottom"', start);
  assert.ok(start >= 0 && end > start, 'footer Help section should exist');
  const help = html.slice(start, end);
  assert.equal((help.match(/Shipping information/g) || []).length, 1);
});') + '"', 'g')) || []).length, 1, href + ' should appear once');
  }
});

test('navigation loader keeps its visual shell hidden without leaking placeholder copy into the DOM', () => {
  const html = read('index.html');
  assert.ok(html.includes('id="navigation-loading"'));
  assert.ok(html.includes('aria-hidden="true" hidden'));
  assert.ok(html.includes('<span class="shopmore-navigation-label" aria-hidden="true"></span>'));
  assert.ok(!html.includes('<span class="shopmore-navigation-label">Loading your discoveries'));
  assert.ok(html.includes('<div id="modal-root" class="modal-root" hidden></div>'));
});

test('product pages show the verified Owerri pickup location and available Flutterwave methods', () => {
  const html = read('index.html');
  assert.ok(html.includes('PICKUP AVAILABLE IN OWERRI'));
  assert.ok(html.includes('Shop 20, Egbu/Naze Road, opposite Gold Hotel Exclusive, before Kendesmond Plaza, Owerri North, Imo State'));
  assert.ok(html.includes('Flutterwave secure checkout'));
  assert.ok(html.includes('src="/assets/flutterwave-icon.svg?v=20261209-footer-icon"'));
  assert.ok(html.includes('ATM / debit'));
  assert.ok(html.includes('Bank transfer'));
  assert.ok(html.includes('href="#/flash-sale" class="shopmore-flash-feature-link"'));
  assert.ok(html.includes('<h2>Special Offers</h2>'));
  assert.ok(!html.includes('id="shopmore-promotions" hidden'));
  assert.ok(html.includes('var wa="https://wa.me/2349121392118?text="'));
});

test('foreign carrier-template paragraphs are removed from customer-facing product descriptions', () => {
  const html = read('index.html');
  assert.ok(html.includes("querySelectorAll('p,li')"));
  assert.ok(html.includes('/USPS|FedEx|UPS/i'));
  assert.ok(html.includes('For Nigeria, delivery options and estimated timing are shown on this product page and confirmed at checkout'));
});

test('customer reviews remain displayed on product pages and are verified server-side', () => {
  const html = read('index.html');
  const api = read('api/reviews.js');
  assert.ok(html.includes('id="product-reviews"'));
  assert.ok(html.includes('Customer reviews'));
  assert.ok(html.includes('Order on WhatsApp'));
  assert.ok(api.includes('verified_purchase: review.verified_purchase === true ? true : false'));
  assert.ok(api.includes('payment_status=eq.paid'));
});
