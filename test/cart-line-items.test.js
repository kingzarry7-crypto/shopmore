const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');

const storefront = fs.readFileSync(require.resolve('../index.html'), 'utf8');

test('cart renders every selected product as its own line with image, options, quantity and line total', () => {
  assert.match(storefront, /class="cart-line"/);
  assert.match(storefront, /data-cart-line-image/);
  assert.match(storefront, /data-cart-line-options/);
  assert.match(storefront, /data-cart-line-total/);
});

test('each cart line has accessible plus and minus controls and respects the selected variant stock', () => {
  const start = storefront.indexOf('function updateCartLineQuantity(index,delta)');
  const end = storefront.indexOf('function removeCartLine(index)', start);
  assert.ok(start >= 0 && end > start, 'cart quantity handler should exist');
  const handler = storefront.slice(start, end);
  assert.match(handler, /Math\.max\(1/);
  assert.match(handler, /Only .* available for this option/);
  assert.match(storefront, /data-cart-quantity-increase/);
  assert.match(storefront, /aria-label="Decrease quantity"/);
  assert.match(storefront, /aria-label="Increase quantity"/);
});

test('cart keeps an explicit remove action and recalculates the order subtotal', () => {
  assert.match(storefront, /data-cart-remove/);
  assert.match(storefront, /money\(sub\(\)\)/);
});


test('cart presents progress and locks checkout using the saved configurable minimum', () => {
  assert.match(storefront, /function cartProgressMarkup\(\)/);
  assert.match(storefront, /minimumOrderConfig\(\)/);
  assert.match(storefront, /Add '\+money\(remaining\)\+' more to unlock checkout/);
  assert.match(storefront, /class="cart-progress-fill" style="width:'/);
  assert.match(storefront, /class="cart-progress-truck" style="left:'/);
  assert.match(storefront, /shopmoreCartTruckRide/);
  assert.match(storefront, /shopmoreCartTruckArrive/);
  assert.match(storefront, /🔓 Go to checkout/);
  assert.match(storefront, /🔒 Add '\+money\(remaining\)\+' to unlock checkout/);
  assert.ok(storefront.includes("cart-progress-track'+(unlocked?' is-complete':'')+'"));
  assert.ok(storefront.includes("#app .cart-progress-track.is-complete:after"));
  assert.match(storefront, /@keyframes shopmoreCartSmoke/);
  assert.match(storefront, /@keyframes shopmoreCartReady/);
  assert.match(storefront, /aria-valuenow=/);
  assert.match(storefront, /class="btn primary cart-checkout is-locked" type="button" disabled/);
  assert.match(storefront, /if\(minimumOrderConfig\(\)\.enabled&&sub\(\)<minimumOrderConfig\(\)\.amount\)return cartPage\(\)/);
  assert.match(storefront, /minimumConfig\.enabled&&sub\(\)<minimumConfig\.amount/);
  assert.match(storefront, /if\(!config\.enabled\)return ''/);
});
test('cart includes working clear-cart, save-for-later and live product recommendations', () => {
  assert.match(storefront, /data-cart-clear/);
  assert.match(storefront, /data-cart-save=/);
  assert.match(storefront, /data-cart-recommend=/);
  assert.match(storefront, /window\.confirm\("Clear all items from your cart\?"\)/);
  assert.match(storefront, /api\("\/api\/wishlist",\{product_ids:\[saveProduct\.id\]\},"POST"\)/);
  assert.match(storefront, /function cartPage\(\)[\s\S]*products\.filter\(function\(p\)/);
});

test('cart quantity and removal actions rerender the animated progress from the new subtotal', () => {
  const start = storefront.indexOf('function updateCartLineQuantity(index,delta)');
  const end = storefront.indexOf('function parseHashRoute(hash)', start);
  const handlers = storefront.slice(start, end);
  assert.match(handlers, /if\(route\.route==="cart"\)render\(false\)/);
  assert.match(handlers, /function removeCartLine\(index\)[\s\S]*render\(false\)/);
});

test('cart banner animates the ShopMore bag into the fixed shopping cart', () => {
  assert.match(storefront, /class="sm-banner"/);
  assert.match(storefront, /class="sm-bag"/);
  assert.match(storefront, /class="sm-cart"/);
  assert.match(storefront, /class="sm-cart"[^>]*aria-label="ShopMore shopping cart"/);
  assert.match(storefront, /id="smBasket"/);
  assert.match(storefront, /id="smMetal"/);
  assert.match(storefront, /id="smWheel"/);
  assert.match(storefront, /<path d="M164 70h111l-17 59h-78z"/);
  assert.match(storefront, /smCartDepth/);
  assert.match(storefront, /@keyframes smHop/);
  assert.match(storefront, /@keyframes smBump/);
  assert.match(storefront, /prefers-reduced-motion:reduce/);
  assert.match(storefront, /Good things/);
  assert.match(storefront, /await!/);
});
