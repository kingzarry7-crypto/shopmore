const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const css = fs.readFileSync(path.join(root, 'assets/premium.css'), 'utf8');

test('premium stylesheet is loaded without replacing storefront behavior', () => {
  assert.match(html, /href="\/assets\/premium\.css"/);
  assert.match(html, /function parse\(\)/);
  assert.match(html, /function placeOrder\(form\)/);
  assert.match(html, /id="app"/);
  assert.match(html, /data-add/);
});

test('premium design includes responsive, accessible storefront states', () => {
  assert.match(css, /\.hero-slider/);
  assert.match(css, /\.card:hover/);
  assert.match(css, /:focus-visible/);
  assert.match(css, /prefers-reduced-motion/);
  assert.match(css, /max-width:640px/);
  assert.match(css, /\.footer-grid/);
});
