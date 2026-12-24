const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const css = fs.readFileSync(path.join(__dirname, '..', 'assets', 'premium.css'), 'utf8');

test('product detail loading uses the transparent ShopMore zigzag mark', () => {
  assert.match(html, /Loading product, please wait\./);
  assert.match(html, /function shopmoreZigzagLoaderMarkup\(/);
  assert.match(html, /d="M3 20 13 6 23 34 33 6 43 34 53 6 61 20"/);
  assert.match(html, /stop-color="#d4af6a"/);
  assert.match(html, /stop-color="#f5e6c8"/);
  assert.match(html, /stop-color="#15803d"/);
  assert.doesNotMatch(html, /shopmore-product-loading[^<]*<div class="emoji">⌛/);
});
test('route, review and payment loading states reuse the zigzag component', () => {
  assert.match(html, /shopmoreZigzagLoaderMarkup\(messages\[routeName\]/);
  assert.match(html, /shopmoreZigzagLoaderMarkup\("Loading reviews, please wait\."/);
  assert.match(html, /checkout:"Loading checkout items and delivery fees…"/);
  assert.match(html, /ShopMore Secure Checkout/);
  assert.match(html, /Secure payment with Flutterwave/);
  assert.match(html, /Your payments are securely processed by Flutterwave/);
});
test('zigzag loader has no panel/background and respects reduced motion', () => {
  assert.match(css, /\.shopmore-zigzag-loader[\s\S]*?background:transparent!important/);
  assert.match(css, /\.shopmore-zigzag-loader>svg path[\s\S]*?animation:shopmoreZigzagDraw/);
  assert.match(css, /@media\(prefers-reduced-motion:reduce\)[\s\S]*?\.shopmore-zigzag-loader>svg path/);
});

test('every storefront route transition reuses the branded homepage loading screen', () => {
  assert.match(html, /class="shopmore-navigation-emblem" src="\/assets\/shopmore-owner-logo\.png"/);
  assert.match(html, /shopmore-navigation-title">Welcome to ShopMore/);
  assert.match(html, /shopmore-navigation-subtitle">Everything you need\. One easy shop\./);
  assert.match(html, /routeChanged&&route\.route!=="home"/);
  assert.match(html, /loader\.classList\.toggle\("is-active",!!isLoading\)/);
  assert.match(html, /#navigation-loading \.shopmore-navigation-spinner path[\s\S]*?animation:shopmoreLaunchDraw/);
});
