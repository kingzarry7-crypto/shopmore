const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const storefrontHtml = fs.readFileSync(path.join(__dirname, '../index.html'), 'utf8');

test('hard-coded seasonal banner is removed while admin-controlled announcements remain', () => {
  assert.doesNotMatch(storefrontHtml, /Merry Christmas/i);
  assert.match(storefrontHtml, /<div class="shopmore-store-announcement" id="shopmore-store-announcement"[^>]*hidden><\/div>/);
  assert.match(storefrontHtml, /function loadStoreAnnouncement\s*\(/);
  assert.match(storefrontHtml, /runShopMoreEnhancement\("store announcement",\s*loadStoreAnnouncement\)/);
  assert.match(storefrontHtml, /\.shopmore-store-announcement\s*\{/);
});
