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
  assert.match(html, /flash-deals\.css/);
});

test('Flash Deals styling stays responsive and does not force horizontal overflow', () => {
  const css = fs.readFileSync(path.join(__dirname, '..', 'assets', 'flash-deals.css'), 'utf8');
  assert.match(css, /grid-template-columns:repeat\(4,minmax\(0,1fr\)\)/);
  assert.match(css, /@media\(max-width:760px\)/);
  assert.match(css, /grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/);
  assert.match(css, /prefers-reduced-motion:reduce/);
});

test('admin promotion guidance explains how to create a timed Flash Deal', () => {
  const admin = fs.readFileSync(path.join(__dirname, '..', 'admin.html'), 'utf8');
  assert.match(admin, /Create automatic promotion or Flash Deal/);
  assert.match(admin, /Selected product IDs/);
  assert.match(admin, /future end time/);
});
