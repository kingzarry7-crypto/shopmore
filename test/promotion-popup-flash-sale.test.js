const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const popup = fs.readFileSync(path.resolve(__dirname, '..', 'assets', 'promotion-popup.js'), 'utf8');
const html = fs.readFileSync(path.resolve(__dirname, '..', 'index.html'), 'utf8');
test('ShopMore popup has no backdrop, panel, or decorative gift treatment', () => {
  assert.match(popup, /background:transparent!important;backdrop-filter:none!important/);
  assert.match(popup, /padding:0!important;border:0!important;border-radius:0!important;background:transparent!important;color:#171717!important;text-align:left!important;box-shadow:none!important/);
  assert.match(popup, /sm-promo-title/);
  assert.match(popup, /sm-promo-deal-image/);
  assert.match(popup, /sm-promo-cta/);
  assert.match(popup, /sm-promo-sparkles,.sm-promo-gift/);
  assert.doesNotMatch(popup, /rgba\(9,12,11/);
});
test('featured popup deal uses real ShopMore products, live prices and discount badges', () => {
  assert.match(popup, /fetch\('\/api\/products'/);
  assert.match(popup, /off\(b\)-off\(a\)/);
  assert.match(popup, /old\(product\)/);
  assert.match(popup, /product\.slug/);
  assert.match(popup, /currency:'NGN'/);
});
test('popup keeps schedule, daily frequency, close controls and optional countdown', () => {
  for (const token of ['popup_enabled','popup_starts_at','popup_ends_at','popup_max_per_day','popup_delay_seconds','Escape','timerId']) assert.ok(popup.includes(token), 'missing '+token);
});
test('homepage loads the plain popup asset version', () => { assert.match(html, /promotion-popup\.js\?v=20261210-plain-popup1/); });
