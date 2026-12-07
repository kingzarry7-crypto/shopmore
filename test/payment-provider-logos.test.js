const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');

test('customer payment information identifies Flutterwave and explains hosted payment choices', () => {
  const html = read('index.html');
  const aboutStart = html.indexOf('function about()');
  const aboutEnd = html.indexOf('\\nfunction ', aboutStart + 10);
  const paymentStart = html.indexOf('function paymentInfoPage()');
  const paymentEnd = html.indexOf('\\nfunction notificationsPage()', paymentStart);
  const about = html.slice(aboutStart, aboutEnd);
  const payment = html.slice(paymentStart, paymentEnd);
  assert.ok(aboutStart >= 0 && aboutEnd > aboutStart, 'About page renderer should exist');
  assert.ok(paymentStart >= 0 && paymentEnd > paymentStart, 'Payment information renderer should exist');
  assert.match(about, /Secure payments/);
  assert.match(payment, /Powered by Flutterwave/);
  assert.match(payment, /ATM\\/debit card or bank transfer/);
  assert.match(payment, /Flutterwave independently verifies/);
  assert.doesNotMatch(payment, /OPay|PalmPay|manual transfer|VISA|Mastercard|Verve/i);
});
