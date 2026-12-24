const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const productsApi = fs.readFileSync(path.join(__dirname, '..', 'api', 'products.js'), 'utf8');

test('Homepage shows a capped Popular Right Now shelf and a separate New Arrivals shelf', () => {
  const home = html.slice(html.indexOf('function home(){'), html.indexOf('function productSortPrice'));
  assert.match(home, /shopMorePopularProducts\(products\)\.slice\(0,10\)/);
  assert.match(home, /<h2>Popular right now<\/h2>/);
  assert.match(home, /shopMoreNewArrivals\(products\)\.slice\(0,10\)/);
  assert.match(home, /<h2>New Arrivals<\/h2>/);
  assert.match(home, /href="#\/new-arrivals">See more new arrivals/);
  assert.doesNotMatch(home, /products\.slice\(0,16\)/);
});

test('New Arrivals page lists the full catalogue in newest-first order', () => {
  assert.match(html, /function shopMoreNewArrivals\(list\)/);
  assert.match(html, /function newArrivalsPage\(\)/);
  assert.match(html, /route:"new-arrivals"/);
  assert.match(html, /route\.route==="new-arrivals"/);
  assert.match(html, /shopMoreNewArrivals\(products\)/);
});

test('Public product feed includes created_at for reliable new-arrival sorting', () => {
  assert.match(productsApi, /select=[^'"]*created_at/);
  assert.match(productsApi, /order=created_at\.desc/);
});

test('New Arrivals heading is centered with breathing room', () => {
  const styles = html.slice(html.indexOf('id="shopmore-home-discovery-sections-v1"'));
  assert.match(styles, /shopmore-new-arrivals-heading\{[^}]*align-items:center/);
  assert.match(styles, /shopmore-new-arrivals-heading\{[^}]*text-align:center/);
  assert.match(styles, /shopmore-new-arrivals-heading\{[^}]*margin:0 auto 22px/);
});


test('homepage uses shimmer product-card skeletons instead of a loading message while products are pending', () => {
  const home = html.slice(html.indexOf('function home(){'), html.indexOf('function productSortPrice'));
  assert.match(home, /shopmore-home-skeleton-grid/);
  assert.match(home, /shopmore-product-skeleton/);
  assert.match(home, /!productsLoaded&&!productsLoadError\?skeleton:unavailable/);
  assert.doesNotMatch(home, /Products are loading/);
  const styles = fs.readFileSync(path.join(__dirname, '..', 'assets', 'premium.css'), 'utf8');
  assert.match(styles, /@keyframes shopmoreSkeletonShimmer/);
  assert.match(styles, /prefers-reduced-motion:reduce[^}]*shopmore-product-skeleton/);
});
