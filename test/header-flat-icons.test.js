const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const html = fs.readFileSync(path.join(__dirname, '../index.html'), 'utf8');

test('header cart uses a plain cart emoji without a panel', () => {
  assert.match(html, /id="cart-link"[^>]*aria-label="Open shopping bag"/);
  assert.match(html, /\.lux-bag-icon\s*\{[^}]*display:\s*none/i);
  assert.match(html, /\.lux-bag::before\s*\{[^}]*content:\s*["']🛒["']/);
  assert.match(html, /\.lux-bag\s*\{[^}]*background:\s*transparent!important[^}]*border:\s*0!important/);
});

test('header search control has no circular button panel', () => {
  assert.match(html, /#search-button\s*\{[^}]*background:\s*transparent!important[^}]*border:\s*0!important[^}]*border-radius:\s*0!important/);
  assert.match(html, /#search-button\s*\{[^}]*box-shadow:\s*none!important/);
});
