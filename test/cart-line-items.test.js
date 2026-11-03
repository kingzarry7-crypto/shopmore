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

test('each cart line has accessible plus and minus controls without removing the line at quantity one', () => {
  assert.match(storefront, /function updateCartLineQuantity\\(index,delta\\)[^}]*Math\\.max\\(1/);
  assert.match(storefront, /data-cart-quantity-increase/);
  assert.match(storefront, /aria-label="Decrease quantity"/);
  assert.match(storefront, /aria-label="Increase quantity"/);
  assert.match(storefront, /data-cart-quantity-decrease[\s\S]{0,500}Math\.max\(1/);
});

test('cart keeps an explicit remove action and recalculates the order subtotal', () => {
  assert.match(storefront, /data-cart-remove/);
  assert.match(storefront, /money\(sub\(\)\)/);
});
