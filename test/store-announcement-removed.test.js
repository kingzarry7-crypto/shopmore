const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const storefrontHtml = fs.readFileSync(path.join(__dirname, '../index.html'), 'utf8');

test('seasonal announcement strip is removed from the storefront shell and startup', () => {
  assert.doesNotMatch(storefrontHtml, /id="shopmore-store-announcement"/);
  assert.doesNotMatch(storefrontHtml, /function loadStoreAnnouncement\s*\(/);
  assert.doesNotMatch(storefrontHtml, /runShopMoreEnhancement\("store announcement",\s*loadStoreAnnouncement\)/);
  assert.doesNotMatch(storefrontHtml, /\.shopmore-store-announcement\s*\{/);
});
