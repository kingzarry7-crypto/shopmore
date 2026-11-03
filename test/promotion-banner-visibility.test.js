const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');

test('active automatic promotions reveal an accessible storefront announcement bar', () => {
  assert.match(html, /\.promo\.has-promotion\s*\{[^}]*display:block!important/s);
  assert.match(html, /bar\.classList\.add\(['"]has-promotion['"]\)/);
  assert.match(html, /bar\.setAttribute\(['"]aria-label['"]/);
});

test('storefront announcement stays hidden when no active promotions are returned', () => {
  assert.match(html, /if\s*\(!promotions\.length\)\s*\{[^}]*classList\.remove\(['"]has-promotion['"]\)/s);
});
