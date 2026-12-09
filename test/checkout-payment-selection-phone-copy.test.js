const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');

test('checkout presents only the Flutterwave payment choice', () => {
  const start = html.indexOf('async function checkout()');
  const end = html.indexOf('\nfunction account()', start);
  assert.ok(start >= 0 && end > start, 'checkout renderer should exist');
  const checkout = html.slice(start, end);
  assert.match(checkout, /value="flutterwave" checked/);
  assert.match(checkout, /ShopMore Secure Checkout/);
  assert.match(checkout, /Your payments are securely processed by Flutterwave/);
  assert.doesNotMatch(checkout, /value="opay"|value="palmpay"|OPay|PalmPay|manual transfer/i);
});

test('every checkout order is sent to the Flutterwave provider', () => {
  const start = html.indexOf('async function placeOrder(form)');
  const end = html.indexOf('\ndocument.addEventListener("click",function(e){', start);
  assert.ok(start >= 0 && end > start, 'place order handler should exist');
  const placeOrder = html.slice(start, end);
  assert.match(placeOrder, /paymentMethod:"flutterwave",paymentProvider:"flutterwave"/);
  assert.match(placeOrder, /api\(\"\/api\/flutterwave\/create\"/);
  assert.doesNotMatch(placeOrder, /paymentProvider:provider|paymentMethod:provider/);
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
