const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');

test('customer About and payment information pages identify secure Flutterwave processing', () => {
  const html = read('index.html');
  const paymentStart = html.indexOf('function paymentInfoPage()');
  const paymentEnd = html.indexOf('function notificationsPage()', paymentStart);
  const aboutStart = html.indexOf('function about()');
  const aboutEnd = html.indexOf('function notificationsPage()', aboutStart);
  const payment = html.slice(paymentStart, paymentEnd);
  const about = html.slice(aboutStart, aboutEnd);
  assert.ok(paymentStart >= 0 && aboutStart > paymentStart, 'payment information renderer should exist');
  assert.ok(aboutEnd > aboutStart, 'About page renderer should exist');
  assert.ok(about.includes('Secure payments'));
  assert.ok(payment.includes('Powered by Flutterwave'));
  assert.ok(payment.includes('ATM/debit card or bank transfer'));
  assert.ok(payment.includes('Flutterwave independently verifies'));
  assert.doesNotMatch(payment, /OPay|PalmPay|manual transfer|VISA|Mastercard|Verve/i);
});
