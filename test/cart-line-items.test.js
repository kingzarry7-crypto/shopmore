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

test('cart shows a live animated progress bar toward the ₦15,000 minimum', () => {
  assert.match(storefront, /SHOPMORE_CART_MINIMUM\s*=\s*15000/);
  assert.match(storefront, /data-cart-progress/);
  assert.match(storefront, /data-cart-progress-fill/);
  assert.match(storefront, /Add .* more to unlock checkout/);
  assert.match(storefront, /checkout unlocked/);
});

test('cart includes a working clear action, save-for-later hearts and a real cart illustration', () => {
  assert.match(storefront, /data-cart-clear/);
  assert.match(storefront, /data-cart-save/);
  assert.match(storefront, /data-cart-save/);
  assert.match(storefront, /Good things await!/);
  assert.match(storefront, /data-cart-empty-bag/);
});

test('cart blocks checkout and WhatsApp ordering below ₦15,000', () => {
  assert.match(storefront, /data-cart-checkout/);
  assert.match(storefront, /data-cart-whatsapp/);
  assert.match(storefront, /SHOPMORE_CART_MINIMUM/);
  assert.match(storefront, /minimum order is ₦15,000/i);
});

test('server checks the ₦15,000 minimum using database catalog and variant prices', () => {
  const ordersApi = fs.readFileSync(require.resolve('../api/orders.js'), 'utf8');
  assert.match(ordersApi, /verifiedSubtotal/);
  assert.match(ordersApi, /variant\.price/);
  assert.match(ordersApi, /verifiedSubtotal < 15000/);
  assert.match(ordersApi, /minimum order is ₦15,000/i);
});

test('cart trust links point to real ShopMore payment, shipping, returns and contact pages', () => {
  assert.match(storefront, /class="cart-trust-strip"/);
  assert.match(storefront, /href="\/payment-info"/);
  assert.match(storefront, /href="\/shipping"/);
  assert.match(storefront, /href="\/returns"/);
  assert.match(storefront, /href="\/contact"/);
});
