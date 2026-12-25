const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const productsApi = fs.readFileSync(path.join(__dirname, '..', 'api', 'products.js'), 'utf8');

test('Homepage restores New In and Best Sellers alongside the promotional hero and category grid', () => {
  const home = html.slice(html.indexOf('function home(){'), html.indexOf('function productSortPrice'));
  assert.match(home, /gadgetAdvertisingHeroMarkup\(products\)/);
  assert.match(home, /shopMoreNewArrivals\(products\)\.slice\(0,8\)/);
  assert.match(home, /shopmore-home-new-arrivals/);
  assert.match(home, /shopmore-home-best-sellers/);
  assert.match(home, /shopMorePopularProducts\(products\)/);
  assert.match(home, /shopmore-home-category-globe/);
  assert.match(home, /flashDealShelfMarkup\(products,'home'\)/);
  assert.match(home, /Featured for you/);
  assert.match(home, /lux-trust container/);
});

test('homepage category display includes ten illustrated category shortcuts', () => {
  const home = html.slice(html.indexOf('function home(){'), html.indexOf('function productSortPrice'));
  assert.match(home, /CATS\.slice\(0,10\)/);
  assert.match(home, /shopmore-home-category-globe/);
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


test('mobile bottom navigation keeps five actions in a white floating liquid-glass pill', () => {
  assert.match(html, /<nav class="lux-mobile-nav" aria-label="Quick navigation">/);
  assert.match(html, /href="#\/"[^>]*>⌂<small>Home<\/small>/);
  assert.match(html, /href="#\/categories"[^>]*>[\s\S]*?<small>Categories<\/small>/);
  assert.match(html, /href="#\/flash-sale"[^>]*>[\s\S]*?<small>Flash Sale<\/small>/);
  assert.match(html, /data-bottom-wishlist>[\s\S]*?<small>Saved<\/small>/);
  assert.match(html, /href="#\/account"[^>]*>◎<small>Account<\/small>/);
  assert.match(html, /grid-template-columns:repeat\(5,minmax\(0,1fr\)\)!important/);
  assert.match(html, /backdrop-filter:blur\(24px\) saturate\(180%\)/);
  assert.match(html, /background:rgba\(255,255,255,.76\)/);
});

test('homepage product cards expose save, share and add-to-cart actions', () => {
  const styles = fs.readFileSync(path.join(__dirname, '..', 'assets', 'shopmore-home-clean.css'), 'utf8');
  const card = html.slice(html.indexOf('function card(p){'), html.indexOf('function initHeroSlider'));
  assert.match(card, /data-wish=/);
  assert.match(card, /data-share-product=/);
  assert.match(card, /data-add=/);
  assert.doesNotMatch(styles, /\.shopmore-home-featured \.product-share-icon[^{]*\{[^}]*display:none/);
  assert.doesNotMatch(styles, /\.shopmore-home-featured \.heart[^{]*\{[^}]*display:none/);
  assert.doesNotMatch(styles, /\.shopmore-home-featured \.add[^{]*\{[^}]*display:none/);
  assert.match(styles, /\.shopmore-reference-home \.shopmore-home-product-shelf \.heart\\?[^}]*display:/);
});


test('homepage add-to-cart opens a configurable bottom sheet and bends the selected product image into the cart', () => {
  assert.match(html, /function openHomepageCartSheet\(id,source\)/);
  assert.match(html, /role="dialog" aria-modal="true" aria-label="Choose product options"/);
  assert.match(html, /variantAttributeControls\(p,variant,selection\)/);
  assert.match(html, /data-sheet-qty/);
  assert.match(html, /data-sheet-add/);
  assert.match(html, /data-sheet-buy/);
  assert.match(html, /shopmore-bend-to-cart/);
  assert.match(html, /@keyframes shopmoreImageBendToCart/);
  assert.match(html, /shopmoreSheetRise/);
  assert.match(html, /prefers-reduced-motion:reduce/);
});


test('product cards align add-to-cart buttons at the bottom despite different title lengths', () => {
  const styles = fs.readFileSync(path.join(__dirname, '..', 'assets', 'shopmore-home-clean.css'), 'utf8');
  assert.match(styles, /#app \\.products>\\.card\\s*\\{/);
  assert.match(styles, /#app \\.products>\\.card>\\.info\\s*\\{[^}]*display:flex/s);
  assert.match(styles, /#app \\.products>\\.card>\\.info>\\.price-row\\s*\\{[^}]*margin-top:auto/s);
  assert.match(styles, /#app \\.products>\\.card>\\.info>\\.add\\s*\\{[^}]*flex:0 0 auto/s);
});


test('product cards stay compact and clamp long names until the product is opened', () => {
  const styles = fs.readFileSync(path.join(__dirname, '..', 'assets', 'shopmore-home-clean.css'), 'utf8');
  assert.match(styles, /#app \.products>\.card>\.info>\.title\s*\{[^}]*-webkit-line-clamp:2/s);
  assert.match(styles, /#app \.products>\.card>\.info>\.\.title\s*\{/);
  assert.match(styles, /#app \.products>\.card>\.info>\.title\s*\{[^}]*max-height:2\.6em/s);
});
