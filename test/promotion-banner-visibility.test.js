const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const script = fs.readFileSync(path.join(root, 'assets', 'promotion-countdown.js'), 'utf8');
const styles = fs.readFileSync(path.join(root, 'assets', 'december-slap-sale.css'), 'utf8');

test('active automatic promotions reveal an accessible animated storefront announcement bar', () => {
  assert.match(styles, /\.promo\.has-promotion\s*\{[^}]*display:block!important/s);
  assert.match(styles, /shopmoreSlapHand/);
  assert.match(script, /bar\.classList\.add\(['"]has-promotion['"]\)/);
  assert.match(script, /bar\.setAttribute\(['"]aria-label['"]/);
  assert.match(html, /promotion-countdown\.js/);
});

test('storefront announcement stays hidden when no active promotions are returned', () => {
  assert.match(script, /if\s*\(!p\)\s*\{[^}]*classList\.remove\(['"]has-promotion['"]\)/s);
});

test('ticker respects reduced-motion preferences and small screens', () => {
  assert.match(styles, /prefers-reduced-motion:\s*reduce/);
  assert.match(styles, /max-width:\s*560px/);
});
