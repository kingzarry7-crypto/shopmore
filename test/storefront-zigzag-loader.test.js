const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const css = fs.readFileSync(path.join(__dirname, '..', 'assets', 'premium.css'), 'utf8');

test('all storefront loading states share the skeleton shimmer component', () => {
  assert.match(html, /function shopmoreSkeletonLoaderMarkup\(message\)/);
  assert.match(html, /shopmoreSkeletonLoaderMarkup\("Loading product, please wait\."\)/);
  assert.match(html, /shopmoreSkeletonLoaderMarkup\(messages\[routeName\]\)/);
  assert.match(html, /shopmoreSkeletonLoaderMarkup\("Loading reviews, please wait\."\)/);
  assert.match(html, /class="shopmore-skeleton-loading"/);
  assert.match(html, /shopmore-skeleton-block shopmore-skeleton-image/);
  assert.match(css, /shopmoreSkeletonShimmer|shopmore-skeleton-block:after/);
  assert.match(css, /prefers-reduced-motion:reduce/);
});

test('retired zigzag and spotlight loading implementations are removed', () => {
  assert.doesNotMatch(html, /shopmoreZigzag|shopmore-zigzag|shopmore-navigation-spinner|shopmore-spotlight-inline|shopmoreSpotlightSweep/);
  assert.doesNotMatch(css, /shopmore-zigzag-loader|shopmoreZigzagDraw/);
  assert.doesNotMatch(html, /<div id="shopmore-launch-screen"[^>]*>[\\s\\S]*?Welcome to ShopMore/);
});

test('navigation and initial startup loaders render shared skeleton blocks only', () => {
  assert.match(html, /class="shopmore-initial-skeleton"/);
  assert.match(html, /class="shopmore-skeleton-loading"/);
  assert.match(html, /shopmore-skeleton-block shopmore-skeleton-line wide/);
  assert.match(html, /function routeLoadingView\(routeName\)/);
  assert.match(html, /shopmoreSkeletonLoaderMarkup\(messages\[routeName\]\)/);
  assert.doesNotMatch(html, /id="navigation-loading"|shopmore-navigation-skeleton|setNavigationLoading/);
  assert.doesNotMatch(css, /shopmore-navigation-loading-card/);
});

test('product image placeholders use shimmer only and never the ShopMore logo loader', () => {
  assert.match(html, /shopmore-product-image-skeleton-loading/);
  assert.match(html, /shopmoreProductImageShimmer/);
  assert.doesNotMatch(html, /background-image:url\(['"]\/assets\/shopmore-owner-logo\.png/);
  assert.doesNotMatch(html, /content:"ShopMore"/);
  assert.match(html, /premium\.css\?v=20261224-skeleton-shimmer-v2/);
});
