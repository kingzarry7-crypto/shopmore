const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');

test('customer About and payment information pages identify secure Flutterwave processing', () => {
  const html = read('index.html');
  const paymentStart = html.indexOf('function paymentInfoPage()');
  const paymentEnd = html.indexOf('function notificationsPage()', paymentStart);
  const payment = html.slice(paymentStart, paymentEnd);
  assert.ok(paymentStart >= 0 && paymentEnd > paymentStart, 'payment information renderer should exist');
  assert.ok(html.includes('<h3>Secure payments</h3>'), 'About page should explain Flutterwave payment security');
  assert.ok(payment.includes('Powered by Flutterwave'));
  assert.ok(payment.includes('ATM/debit card or bank transfer'));
  assert.ok(payment.includes('Flutterwave independently confirms'));
  assert.doesNotMatch(payment, /OPay|PalmPay|manual transfer|VISA|Mastercard|Verve/i);
});

test('About page Flutterwave logo uses the verified local brand asset', () => {
  const html = read('index.html');
  const asset = read('assets/flutterwave-icon.svg');
  const aboutStart = html.indexOf('<div class="sm-about-payment">');
  const aboutEnd = html.indexOf('</div>', aboutStart);
  const about = html.slice(aboutStart, aboutEnd);
  assert.ok(aboutStart >= 0, 'About page payment partner block should exist');
  assert.match(about, /<img[^>]+src="\/assets\/flutterwave-icon\.svg\?v=20261209-about-local"/);
  assert.match(asset, /<title id="title">Flutterwave<\/title>/);
  assert.doesNotMatch(about, /www\.flutterwave\.com\/brand/);
});

test('Why ShopMore card displays the Flutterwave brand icon instead of a placeholder block', () => {
  const html = read('index.html');
  const start = html.indexOf('function why()');
  const end = html.indexOf('function contact()', start);
  const why = html.slice(start, end);
  assert.ok(start >= 0 && end > start, 'Why ShopMore renderer should exist');
  assert.match(why, /<div class="why-icon why-flutterwave-icon"><img src="\/assets\/flutterwave-icon\.svg\?v=20261209-why-logo" alt="Flutterwave"/);
  assert.doesNotMatch(why, /<div class="why-icon">▣<\/div>/);
  assert.match(html, /why-icon\.why-flutterwave-icon img\{display:block;width:34px;height:34px;object-fit:contain\}/);
});

test('Returns & Refunds opening panel uses the readable ShopMore light panel in dark mode', () => {
  const html = read('index.html');
  assert.match(html, /#app \.returns-page \.info-hero\{[\s\S]*?background:#fff!important;[\s\S]*?color:#17231d!important/);
  assert.match(html, /#app \.returns-page \.info-hero h1\{color:#17231d!important\}/);
  assert.match(html, /#app \.returns-page \.info-hero p\{color:#58665e!important\}/);
});
