const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');

test('customer payment information identifies Flutterwave and explains hosted payment choices', () => {
  const html = read('index.html');
  const about = html.slice(html.indexOf('function about()'), html.indexOf('function paymentInfoPage()'));
  const payment = html.slice(html.indexOf('function paymentInfoPage()'), html.indexOf('function notificationsPage()'));
  assert.match(about, /Secure payments/);
  assert.match(payment, /Powered by Flutterwave/);
  assert.match(payment, /ATM\/debit card or bank transfer/);
  assert.match(payment, /Flutterwave independently verifies/);
  assert.doesNotMatch(payment, /OPay|PalmPay|manual transfer/i);
});
