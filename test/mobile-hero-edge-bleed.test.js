'use strict';

const fs = require('node:fs');
const test = require('node:test');
const assert = require('node:assert/strict');

test('mobile hero edge bleed covers admin-managed and legacy image layers without changing layout width', () => {
  const html = fs.readFileSync('index.html', 'utf8');
  assert.match(html, /shopmore-mobile-hero-image-edge-bleed-v2/);
  assert.match(html, /\.hero-managed-picture[\s\S]*?inset:-2px!important/);
  assert.match(html, /\.hero-managed-image[\s\S]*?object-fit:cover!important/);
  assert.match(html, /\.hero-photo-image[\s\S]*?width:100%!important/);
  assert.match(html, /\.hero-slider\{[\s\S]*?overflow:hidden!important/);
  assert.match(html, /@media\(max-width:767px\)/);
});
