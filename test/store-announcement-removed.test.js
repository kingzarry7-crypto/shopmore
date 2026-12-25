const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const storefrontHtml = fs.readFileSync(path.join(__dirname, '../index.html'), 'utf8');

test('seasonal Christmas announcements are suppressed while ordinary admin announcements remain available', () => {
  assert.doesNotMatch(storefrontHtml, /Merry Christmas/i);
  assert.match(storefrontHtml, /function isSeasonalAnnouncement\s*\(/);
  assert.match(storefrontHtml, /if\s*\(isSeasonalAnnouncement\(message\)\)\s*message\s*=\s*''/);
  assert.match(storefrontHtml, /bar\.textContent\s*=\s*message;\s*bar\.hidden\s*=\s*!message;/);
  assert.match(storefrontHtml, /function loadStoreAnnouncement\s*\(/);
  assert.match(storefrontHtml, /runShopMoreEnhancement\("store announcement",\s*loadStoreAnnouncement\)/);
  assert.match(storefrontHtml, /\.shopmore-store-announcement\s*\{/);
});

test('seasonal avatar hat styling and decoration script are removed', () => {
  assert.doesNotMatch(storefrontHtml, /shopmore-christmas-avatar-hats/);
  assert.doesNotMatch(storefrontHtml, /sm-christmas-avatar-hat/);
  assert.doesNotMatch(storefrontHtml, /sm-christmas-avatar-host/);
});
