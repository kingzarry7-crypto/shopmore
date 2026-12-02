const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');

test('storefront promotion banner tells customers the minimum eligible subtotal', () => {
  const api = read('api/promotions.js');
  const ticker = read('assets/promotion-countdown.js');
  assert.match(api, /minimum_subtotal/);
  assert.match(ticker, /MINIMUM ORDER/);
  assert.match(ticker, /p\.minimum_subtotal/);
  assert.match(ticker, /DISCOUNT APPLIED AUTOMATICALLY AT CHECKOUT/);
});
