const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');

test('persisted cart and wishlist values are normalized before storefront rendering', () => {
  assert.match(html, /Array\.isArray\(f\)&&!Array\.isArray\(x\)/);
  assert.match(html, /cart=read\("shopmore_cart",\[\]\)\.filter\(function\(item\)\{return item&&typeof item==="object"&&!Array\.isArray\(item\)\}\)/);
  assert.match(html, /wishIds=read\("shopmore_wishlist",\[\]\)\.filter\(function\(id\)\{return typeof id==="string"\|\|typeof id==="number"\}\)/);
});

test('cart totals tolerate malformed individual stored entries', () => {
  assert.match(html, /function count\(\)\{return cart\.reduce\(function\(s,x\)\{return s\+Number\(x&&x\.qty\|\|0\)\},0\)\}/);
  assert.match(html, /function sub\(\)\{return cart\.reduce\(function\(s,x\)\{return s\+Number\(x&&x\.price\|\|0\)\*Number\(x&&x\.qty\|\|0\)\},0\)\}/);
});

test('header cart and saved-item number badges are hidden without disabling navigation', () => {
  assert.match(html, /id="shopmore-hide-header-count-numbers"/);
  assert.match(html, /\.lux-topbar #cart-count,\.lux-topbar #wish-count\{display:none!important\}/);
  assert.match(html, /id="cart-link"/);
});


test('storefront keeps native document scrolling on touch devices and desktop', () => {
  const css = fs.readFileSync(path.join(__dirname, '..', 'assets', 'premium.css'), 'utf8');
  assert.match(css, /Final cross-device native scrolling baseline/);
  assert.match(css, /html,body\{[\s\S]*?overflow-y:auto!important/);
  assert.match(css, /#app,#app>\#view,#view\{[\s\S]*?overflow-y:visible!important/);
  assert.match(css, /touch-action:pan-y pinch-zoom!important/);
  assert.doesNotMatch(css, /(?:html|body|#app|#view)\s*\{[^}]*overflow-y\s*:\s*(?:hidden|scroll)\s*!important/i);
});

test('mobile shopping header stays fixed while the document scrolls beneath it', () => {
  const css = fs.readFileSync(path.join(__dirname, '..', 'assets', 'premium.css'), 'utf8');
  assert.match(css, /Pin the entire mobile shopping panel to the viewport/);
  assert.match(css, /#app \.lux-header\{[\s\S]*?position:fixed!important/);
  assert.match(css, /top:0!important/);
  assert.match(css, /left:0!important/);
  assert.match(css, /right:0!important/);
  assert.match(css, /z-index:1000!important/);
  assert.match(css, /#app \.lux-header \.lux-cats/);
  assert.match(css, /#app \.lux-header\{[\s\S]*?touch-action:pan-y pinch-zoom!important/);
  assert.match(css, /#app \.lux-header\{[\s\S]*?overscroll-behavior-y:auto!important/);
  assert.doesNotMatch(css, /Mobile: let the storefront header travel with the document/);
  assert.match(css, /#app #view\{[\s\S]*?padding-top:var\(--shopmore-header-height,154px\)!important/);
  assert.match(html, /id="shopmore-dynamic-header-clearance"/);
  assert.match(html, /new ResizeObserver\(schedule\)/);
  assert.match(html, /getBoundingClientRect\(\)\.height/);
});

test('product catalogue is saved locally and restored after temporary API failures', () => {
  assert.match(html, /shopmore_product_catalog_cache_v1/);
  assert.match(html, /function readCachedProducts\(\)/);
  assert.match(html, /Date\.now\(\)-Number\(cache\.savedAt\|\|0\)>259200000/);
  assert.match(html, /localStorage\.setItem\("shopmore_product_catalog_cache_v1"/);
  assert.match(html, /if\(cached&&cached\.length\)\{products=cached;productsLoadError="";productsLoaded=true/);
});

test('product requests are deduplicated while a catalogue request is already running', () => {
  assert.match(html, /var productLoadPromise=null/);
  assert.match(html, /function loadProducts\(\)\{if\(productLoadPromise\)return productLoadPromise/);
  assert.match(html, /productLoadPromise=request\(0\)\.finally\(function\(\)\{productLoadPromise=null(?:;[^}]*)?\}\)/);
});

test('unknown product routes show a product-specific message and a browse-products recovery link', () => {
  assert.ok(html.includes('function notFound(){var isMissingProduct=!!(route&&route.route==="product")'));
  assert.ok(html.includes('Product not found'));
  assert.ok(html.includes('href="/shop">Browse products'));
  assert.ok(html.includes('Page not found'));
});


test('mobile product catalogue requests allow slower connections while server enrichment runs concurrently', () => {
  assert.match(html, /setTimeout\(function\(\)\{controller\.abort\(\)\},20000\)/);
  const api = fs.readFileSync(path.join(__dirname, '..', 'api', 'products.js'), 'utf8');
  assert.match(api, /const \[variantsResult,salesResult,promotionsResult\]=await Promise\.allSettled\(/);
  assert.match(api, /promotionsResult\.status==='fulfilled'&&promotionsResult\.value\.ok/);
});
