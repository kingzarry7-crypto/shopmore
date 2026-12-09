const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');

const read = file => fs.readFileSync(file, 'utf8');

test('ShopMore exposes shipping, privacy, terms, returns and contact information', () => {
  const html = read('index.html');
  assert.match(html, /href="\/shipping"/);
  assert.match(html, /href="\/privacy"/);
  assert.match(html, /href="\/terms"/);
  assert.ok(html.includes('href="/shipping#returns-refunds"'));
  assert.ok(!html.includes('href="#/returns"'));
  assert.match(html, /href="#\/contact"/);
  assert.match(html, /https:\/\/wa\.me\/2349121392118/);
  assert.doesNotMatch(html, /href="tel:\+2349121392118"/);
  assert.doesNotMatch(html, /09121392118/);
});

test('public policy pages contain operational guidance rather than draft placeholders', () => {
  const privacy = read('privacy.html');
  const terms = read('terms.html');
  const shipping = read('shipping.html');
  assert.match(privacy, /Information we collect/);
  assert.match(privacy, /Your privacy rights/);
  assert.doesNotMatch(privacy, /should be reviewed|should add its verified/i);
  assert.match(terms, /Payment safety/);
  assert.match(terms, /Flutterwave’s secure hosted payment page/);
  assert.match(shipping, /Delivery charges/);
  assert.match(shipping, /Order tracking/);
  assert.ok(shipping.includes('id="returns-refunds"'));
  assert.match(shipping, /Eligible return reasons/);
  assert.match(shipping, /id="returns-refunds"/);
  assert.match(shipping, /Eligible return reasons/);
});

test('Cloudflare asset build includes the public shipping policy', () => {
  const build = read('scripts/build-cloudflare.js');
  assert.match(build, /'shipping\.html'/);
});

test('public policies describe Flutterwave as the only customer checkout provider', () => {
  const privacy = read('privacy.html');
  const terms = read('terms.html');
  assert.match(privacy, /All ShopMore customer checkout payments are processed through Flutterwave/);
  assert.match(terms, /All ShopMore customer checkout payments are processed through Flutterwave/);
  assert.doesNotMatch(privacy + terms, /OPay and PalmPay transfers are handled|manual transfers after checking receipt/i);
});
