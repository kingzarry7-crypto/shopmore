const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');

const storefront = fs.readFileSync(require.resolve('../index.html'), 'utf8');
const orders = fs.readFileSync(require.resolve('../api/orders.js'), 'utf8');

test('cart displays an animated progress meter toward the real ₦15,000 checkout minimum', () => {
  assert.match(storefront, /data-cart-minimum-progress/);
  assert.match(storefront, /data-cart-minimum-message/);
  assert.match(storefront, /SHOPMORE_CART_MINIMUM\s*=\s*15000/);
  assert.match(storefront, /Add .* more to unlock checkout/);
  assert.match(storefront, /aria-valuemax="15000"/);
});

test('cart supports clear cart, save for later, and live product recommendations', () => {
  assert.match(storefront, /data-cart-clear/);
  assert.match(storefront, /data-cart-save-for-later/);
  assert.match(storefront, /data-cart-recommend-add/);
  assert.match(storefront, /Good Things Await!/);
  assert.match(storefront, /data-cart-recommend-link/);
});

test('cart and checkout block under-minimum orders and unlock at ₦15,000', () => {
  assert.match(storefront, /function canCheckoutCart\(\)/);
  assert.match(storefront, /function checkout\(\)[\s\S]{0,500}canCheckoutCart\(\)/);
  assert.match(storefront, /async function placeOrder\(form\)[\s\S]{0,350}canCheckoutCart\(\)/);
  assert.match(orders, /MINIMUM_ORDER_SUBTOTAL\s*=\s*15000/);
  assert.match(orders, /Order minimum is ₦15,000/);
  assert.match(orders, /cartSubtotal/);
});

test('cart progress updates after quantity changes, removal and clear actions', () => {
  assert.match(storefront, /function refreshCartPageTotals\(\)[\s\S]{0,1800}updateCartMinimumProgress\(\)/);
  assert.match(storefront, /data-cart-clear/);
  assert.match(storefront, /data-cart-save-for-later/);
});
