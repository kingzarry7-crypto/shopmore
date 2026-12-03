const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const script = fs.readFileSync(path.join(root, 'assets', 'promotion-countdown.js'), 'utf8');
const styles = fs.readFileSync(path.join(root, 'assets', 'december-slap-sale.css'), 'utf8');

test('active automatic promotions reveal a high-contrast animated storefront banner', () => {
  assert.match(styles, /#app \\.promo,#app \\.promo\\.has-promotion\\s*\\{[^}]*display:flex!important/s);
  assert.match(styles, /shopmoreSlapHand/);
  assert.match(styles, /shopmoreDiscountBreath/);
  assert.match(script, /bar\\.classList\\.add\\(['"]has-promotion['"]\\)/);
  assert.match(script, /bar\\.setAttribute\\(['"]aria-label['"]/);
  assert.match(html, /promotion-countdown\\.js/);
});

test('storefront announcement stays empty when no active promotions are returned', () => {
  assert.match(script, /if\\s*\\(!p\\)\\s*\\{[^}]*classList\\.remove\\(['"]has-promotion['"]\\)/s);
});

test('ticker remains visible on small screens and reduced-motion devices retain a visible slap pose', () => {
  assert.match(styles, /prefers-reduced-motion:\\s*reduce/);
  assert.match(styles, /max-width:620px/);
  assert.match(styles, /#app \\.promo-slap-hand\\{opacity:1!important/);
});
