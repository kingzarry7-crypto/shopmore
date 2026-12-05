const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

test('Flash Deals use real promotion expiry timestamps and render on homepage and search', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  assert.match(html, /function flashDealCampaign\(product\)/);
  assert.match(html, /Date\.parse\(p\.ends_at\)/);
  assert.match(html, /data-flash-end=/);
  assert.match(html, /function updateShopMoreFlashCountdowns\(\)/);
  assert.match(html, /flashDealShelfMarkup\(products,'home'\)/);
  assert.match(html, /flashDealShelfMarkup\(list,"search"\)/);
  assert.match(html, /updateShopMoreFlashCountdowns\(\)/);
  assert.match(html, /shopmore-flash-overlay/);
  assert.match(html, /shopmore-flash-saving/);
  assert.match(html, /shopmore-flash-add/);
  assert.match(html, /data-add=/);
});

test('Flash Deals styling is ShopMore teal/green, responsive, and avoids horizontal overflow', () => {
  const css = fs.readFileSync(path.join(__dirname, '..', 'assets', 'flash-deals.css'), 'utf8');
  assert.match(css, /background:#0f6e56/);
  assert.match(css, /color:#8be06d/);
  assert.match(css, /grid-template-columns:repeat\(4,minmax\(0,1fr\)\)/);
  assert.match(css, /@media\(max-width:760px\)/);
  assert.match(css, /grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/);
  assert.match(css, /prefers-reduced-motion:reduce/);
  assert.doesNotMatch(css, /background:\s*#ff[0-9a-f]{4,6}/i);
});

test('admin promotion guidance explains how to create a timed Flash Deal', () => {
  const admin = fs.readFileSync(path.join(__dirname, '..', 'admin.html'), 'utf8');
  assert.match(admin, /Create automatic promotion or Flash Deal/);
  assert.match(admin, /Selected product IDs/);
  assert.match(admin, /future end time/);
});

test('Flash Deal panel stays in the product information area and never covers product photos', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  const fn = html.slice(html.indexOf('function flashDealCardMarkup'), html.indexOf('function flashDealShelfMarkup'));
  assert.match(fn, /replace\('<div class="info">','<div class="info">'\+overlay\)/);
  assert.equal(fn.includes("replace('</div><div class=\"info\">',overlay"), false);
  const css = fs.readFileSync(path.join(__dirname, '..', 'assets', 'flash-deals.css'), 'utf8');
  const panel = css.match(/\.shopmore-flash-overlay\{([^}]*)\}/);
  assert.ok(panel, 'Flash Deal panel styles should exist');
  assert.match(panel[1], /position:relative/);
  assert.doesNotMatch(panel[1], /position:absolute|bottom:/);
});

test('Flash Deal countdown uses red text without a bright green countdown panel', () => {
  const css = fs.readFileSync(path.join(__dirname, '..', 'assets', 'flash-deals.css'), 'utf8');
  const countdown = css.match(/\.shopmore-flash-countdown\{([^}]*)\}/);
  assert.ok(countdown, 'countdown styling should exist');
  assert.match(countdown[1], /color:#ff4d5a/);
  assert.match(countdown[1], /background:rgba\(255,255,255,\.08\)/);
  assert.doesNotMatch(countdown[1], /background:#8be06d/);
});
