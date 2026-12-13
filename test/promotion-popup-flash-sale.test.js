const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const popup = fs.readFileSync(path.resolve(__dirname, '..', 'assets', 'promotion-popup.js'), 'utf8');
const html = fs.readFileSync(path.resolve(__dirname, '..', 'index.html'), 'utf8');

test('ShopMore popup follows the festive full-screen sliding reference design', () => {
  assert.match(popup, /background:rgba\(0,0,0,\.78\)!important/);
  assert.match(popup, /sm-promo-title/);
  assert.match(popup, /sm-promo-burst/);
  assert.match(popup, /sm-promo-gift-box/);
  assert.match(popup, /sm-promo-gift-emoji/);
  assert.match(popup, /sm-promo-deal-badge/);
  assert.match(popup, /sm-promo-cta/);
  assert.match(popup, /translateX\(115%\)/);
  assert.match(popup, /translateX\(-115%\)/);
  assert.match(popup, /setInterval\(\(\)=>show\(index\+1\),4200\)/);
  assert.match(popup, /prefers-reduced-motion:reduce/);
});

test('featured popup deals use real ShopMore products, live prices and discount badges', () => {
  assert.match(popup, /fetch\('\/api\/products'/);
  assert.match(popup, /off\(b\)-off\(a\)/);
  assert.match(popup, /old\(p\)/);
  assert.match(popup, /p\.slug/);
  assert.match(popup, /currency:'NGN'/);
  assert.match(popup, /slice\(0,4\)/);
});

test('popup keeps schedule, daily frequency, close controls and optional countdown', () => {
  for (const token of ['popup_enabled','popup_starts_at','popup_ends_at','popup_max_per_day','popup_delay_seconds','Escape','countdownId','clearInterval(countdownId)']) assert.ok(popup.includes(token), 'missing '+token);
});

test('homepage loads the new sliding popup asset version', () => { assert.match(html, /promotion-popup\.js\?v=20261214-aliexpress-slide-popup1/); });
