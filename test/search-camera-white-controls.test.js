const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');

test('search and product camera controls use white panels and black-and-white icons', () => {
  const html = fs.readFileSync('index.html', 'utf8');
  const css = fs.readFileSync('assets/visual-product-scan.css', 'utf8');
  assert.ok(html.includes('id="shopmore-search-camera-white-controls"'));
  assert.ok(html.includes('#search-button svg{fill:none!important}'));
  assert.ok(html.includes('#shopmore-visual-scan svg{fill:#fff!important}'));
  assert.ok(html.includes('background:#fff!important;color:#111!important'));
  assert.ok(css.includes('background:#fff!important;color:#111!important;border:1px solid #d9d9d9!important'));
  assert.ok(html.includes('visual-product-scan.css?v=20261205-white-search-camera1'));
});
