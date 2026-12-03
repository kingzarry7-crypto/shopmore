'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const css = fs.readFileSync(path.join(root, 'assets', 'premium.css'), 'utf8');

test('success feedback uses a checkmark toast anchored near the bottom, not the viewport centre', () => {
  const start = html.indexOf('function toast(m,type)');
  const end = html.indexOf('function shareProduct', start);
  assert.ok(start >= 0 && end > start, 'shared toast function must exist');
  const toast = html.slice(start, end);
  assert.match(toast, /is-success/);
  assert.match(toast, /shopmore-toast-icon/);
  assert.match(toast, /<path d="m7 12\.5 3\.2 3\.2L17\.5 8"/);
  assert.doesNotMatch(toast, /top:50%|translate\(-50%,-50%\)/);
  assert.match(toast, /toast-root/);
});

test('toast remains above panels and bottom navigation without intercepting taps', () => {
  assert.match(css, /\.shopmore-toast-notice[\s\S]*?bottom:24px!important/);
  assert.match(css, /z-index:2147483647!important/);
  assert.match(css, /bottom:calc\(76px \+ env\(safe-area-inset-bottom,0px\)\)!important/);
  assert.match(css, /pointer-events:none!important/);
  assert.match(css, /\.shopmore-toast-notice\.is-visible/);
  assert.match(css, /background:rgba\(29,25,25,\.97\)!important/);
});
