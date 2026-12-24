'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');

test('homepage product requests have a bounded timeout and keep the existing retry/cache fallback', () => {
  const html = read('index.html');
  assert.ok(html.includes('new AbortController()'));
  assert.ok(html.includes('setTimeout(function(){controller.abort()},20000)'));
  assert.ok(html.includes('if(attempt<2)'));
  assert.ok(html.includes('readCachedProducts()'));
  assert.ok(html.includes('shopmore_product_catalog_cache_v1'));
});

test('public product catalogue responses use short shared caching with stale revalidation', () => {
  const api = read('api/products.js');
  assert.ok(api.includes('public, max-age=15, s-maxage=30, stale-while-revalidate=120'));
  assert.ok(api.includes('active=eq.true'));
});

test('footer places order tracking in Company and removes Help and My Account links', () => {
  const html = read('index.html');
  const footerStart = html.indexOf('<footer class="lux-footer">');
  const footerEnd = html.indexOf('</footer>', footerStart);
  assert.ok(footerStart >= 0 && footerEnd > footerStart, 'footer should exist');
  const footer = html.slice(footerStart, footerEnd);
  const companyStart = footer.indexOf('>Company</h4>');
  const visitStart = footer.indexOf('>Visit Shop More</h4>', companyStart);
  assert.ok(companyStart >= 0 && visitStart > companyStart, 'Company section should exist');
  const company = footer.slice(companyStart, visitStart);
  assert.ok(company.includes('Track your order'), 'Track your order should be in Company');
  assert.ok(company.includes('href="#/account/orders"'), 'Track your order should open customer orders');
  assert.ok(company.includes('Shipping information'), 'Shipping information should remain in Company');
  assert.ok(!footer.includes('>Help</h4>'), 'footer Help section should be removed');
  assert.ok(!footer.includes('My account'), 'My account footer link should be removed');
  assert.ok(!footer.includes('href="#/account"'), 'account shortcut should be removed');
  assert.ok(!footer.includes('Returns &amp; refunds'), 'separate returns footer link should be removed');
  assert.ok(!footer.includes('href="#/returns"'), 'separate returns route should not be linked in footer');
  const drawer = html.slice(html.indexOf('<nav class="lux-menu-links">'), html.indexOf('</nav>', html.indexOf('<nav class="lux-menu-links">')));
  assert.ok(drawer.includes('href="/shipping"'), 'main menu should point to Shipping Information');
  assert.ok(!drawer.includes('Returns &amp; refunds'), 'main menu should not show a separate returns destination');
  const guestInfo = html.slice(html.indexOf('<section class="guest-info-accordions">'), html.indexOf('</section>', html.indexOf('<section class="guest-info-accordions">')));
  assert.ok(!guestInfo.includes('Returns &amp; refunds'), 'guest information should not show a separate returns destination');
});

test('returns and refunds policy is included in Shipping Information', () => {
  const shipping = read('shipping.html');
  assert.ok(shipping.includes('id="returns-refunds"'));
  for (const phrase of ['7-day issue reporting window', 'Eligible return reasons', 'Change-of-mind returns', 'Review, refunds and resolution']) {
    assert.ok(shipping.includes(phrase), 'shipping page should include ' + phrase);
  }
  assert.ok(!shipping.includes('href="/returns"'), 'shipping page should not link to a separate returns page');
  assert.ok(read('privacy.html').includes('href="/shipping#returns-refunds"'));
  assert.ok(read('terms.html').includes('href="/shipping#returns-refunds"'));
});

test('legacy navigation overlay is removed and the initial shell uses the shared skeleton shimmer', () => {
  const html = read('index.html');
  assert.ok(!html.includes('id="navigation-loading"'));
  assert.ok(!html.includes('shopmore-navigation-skeleton-image'));
  assert.ok(!html.includes('shopmore-navigation-loading'));
  assert.ok(html.includes('class="shopmore-initial-skeleton"'));
  assert.ok(html.includes('class="shopmore-skeleton-loading"'));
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
  assert.ok(html.includes('var wa="https://wa.me/2349034832649?text="'));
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
