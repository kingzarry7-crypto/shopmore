const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const html = fs.readFileSync(path.join(__dirname, '../index.html'), 'utf8');

test('header cart uses a plain cart emoji without a panel', () => {
  assert.match(html, /id="cart-link"[^>]*aria-label="Open shopping bag"/);
  assert.match(html, /#app a#cart-link\.lux-bag \.lux-bag-icon\s*\{[^}]*display:\s*none/i);
  assert.match(html, /#app a#cart-link\.lux-bag::before\s*\{[^}]*content:\s*["']🛒["']/);
  assert.match(html, /#app a#cart-link\.lux-bag\s*\{[^}]*background:\s*transparent!important[^}]*border:\s*0!important/);
});

test('header search control has no circular button panel', () => {
  assert.match(html, /#app \.lux-search #search-button\s*\{[^}]*background:\s*transparent!important[^}]*border:\s*0!important[^}]*border-radius:\s*0!important/);
  assert.match(html, /#app \.lux-search #search-button\s*\{[^}]*box-shadow:\s*none!important/);
});
