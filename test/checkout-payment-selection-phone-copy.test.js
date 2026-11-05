const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');

test('checkout payment radio changes the visible selected provider when tapped', () => {
  const start = html.indexOf('function bind()');
  const end = html.indexOf('\nfunction ', start + 10);
  assert.ok(start >= 0 && end > start, 'storefront bind function should exist');
  const bind = html.slice(start, end);
  assert.match(bind, /checkoutPaymentList\.addEventListener\("change"/);
  assert.match(bind, /\.checkout-payment[^\n]*classList\.toggle\("active"/);
});

test('PalmPay selection is submitted as PalmPay, not silently downgraded to OPay', () => {
  const start = html.indexOf('async function placeOrder(form)');
  const end = html.indexOf('\nfunction ', start + 10);
  assert.ok(start >= 0 && end > start, 'place order handler should exist');
  const placeOrder = html.slice(start, end);
  assert.match(placeOrder, /paymentProvider:provider==="flutterwave"\?"flutterwave":provider==="palmpay"\?"palmpay":"opay"/);
  assert.match(placeOrder, /paymentMethod:provider==="flutterwave"\?"flutterwave":"opay"/);
});

test('phone signup has no sample number or explanatory sample-number note', () => {
  const start = html.indexOf('function renderAuthForm()');
  const end = html.indexOf('\nfunction normalizePhoneWithCountry', start);
  assert.ok(start >= 0 && end > start, 'auth renderer should exist');
  const auth = html.slice(start, end);
  assert.match(auth, /id="auth-phone"/);
  assert.doesNotMatch(auth, /placeholder="8012345678"/);
  assert.doesNotMatch(auth, /Use your phone number without the leading 0/);
});
