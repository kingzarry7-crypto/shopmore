const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const storefront = fs.readFileSync(path.join(__dirname, '../index.html'), 'utf8');
const adminSettings = fs.readFileSync(path.join(__dirname, '../admin-store-settings.js'), 'utf8');

test('promotional popup preserves the complete uploaded image instead of cropping it', () => {
  assert.match(storefront, /\.sm-promo-image-wrap\{[^}]*max-height:42dvh/);
  assert.match(storefront, /\.sm-promo-image\{[^}]*height:auto;max-height:42dvh;object-fit:contain/);
  assert.doesNotMatch(storefront, /\.sm-promo-image\{[^}]*object-fit:cover/);
  assert.match(storefront, /@media\(max-width:560px\)[^}]*\.sm-promo-image-wrap\{max-height:42dvh\}/);
});

test('admin popup image preview also displays the complete uploaded image', () => {
  assert.match(adminSettings, /max-height:120px;object-fit:contain/);
  assert.match(adminSettings, /max-height:120px;object-fit:contain/);
  assert.doesNotMatch(adminSettings, /popup[^\n]*object-fit:cover/i);
});
