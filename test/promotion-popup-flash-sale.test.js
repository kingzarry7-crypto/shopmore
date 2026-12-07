const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const popup = fs.readFileSync(path.resolve(__dirname, '..', 'assets', 'promotion-popup.js'), 'utf8');
const html = fs.readFileSync(path.resolve(__dirname, '..', 'index.html'), 'utf8');

test('ShopMore promotional popup matches the white-and-gold reference layout', () => {
  assert.match(popup, /background:#fff/);
  assert.match(popup, /sm-promo-brand-mark/);
  assert.match(popup, /SHOPMORE EXCLUSIVE/);
  assert.match(popup, /Popular deals/);
  assert.match(popup, /sm-promo-deals/);
  assert.match(popup, /linear-gradient\(100deg,#a77b2d/);
  assert.match(popup, /Maybe later/);
});

test('popular deals load real ShopMore products and display calculated listed-price discounts', () => {
  assert.match(popup, /fetch\('\/api\/products'/);
  assert.match(popup, /sales_count/);
  assert.match(popup, /oldOf\(p\)/);
  assert.match(popup, /Math\.round\(\(old-price\)\/old\*100\)/);
  assert.match(popup, /toLocaleString\('en-NG',\{style:'currency',currency:'NGN'/);
  assert.match(popup, /encodeURIComponent\(product\.slug\)/);
});
test('Flash Sale popup countdown is shown only when an actual end time is configured', () => {
  assert.match(popup, /Date\.parse\(s\.popup_ends_at\|\|''\)/);
  assert.match(popup, /Number\.isFinite\(endAt\)&&endAt>Date\.now\(\)/);
  assert.match(popup, /setInterval\(updateCountdown,1000\)/);
  assert.match(popup, /clearInterval\(countdownInterval\)/);
});

test('homepage loads the updated promotional popup asset version', () => {
  assert.match(html, /promotion-popup\.js\?v=20261207-reference-style1/);
});
