'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const js = fs.readFileSync(path.join(__dirname, '..', 'assets', 'size-advisor.js'), 'utf8');
const css = fs.readFileSync(path.join(__dirname, '..', 'assets', 'size-advisor.css'), 'utf8');

test('product size guide assets are loaded by the storefront', () => {
  assert.match(html, /\/assets\/size-advisor\.css\?v=/);
  assert.match(html, /\/assets\/size-advisor\.js\?v=[^\"']+/);
});

test('size guide opens from size options on product details and supports chart and live measurements', () => {
  assert.match(js, /getAttribute\(['"]data-opt-select['"]\)/);
  assert.match(js, /data-variant-attribute-name/);
  assert.match(js, /Size Guide/);
  assert.match(js, /Find My Size/);
  assert.match(js, /Size Chart/);
  assert.match(js, /ResizeObserver|MutationObserver/);
  assert.match(js, /height/);
  assert.match(js, /weight/);
  assert.match(js, /bust/);
  assert.match(js, /waist/);
  assert.match(js, /hips/);
  assert.match(js, /localStorage/);
  assert.match(js, /recommendationReason/);
  assert.match(js, /fall within this size/);
  assert.match(js, /fall outside this size/);
  assert.match(css, /prefers-reduced-motion/);
  assert.match(css, /@media/);
});


test('size recommendation explanation receives the seller chart in every render path', () => {
  assert.match(js, /function findMarkup\(p, estimate, chart\)/);
  assert.match(js, /findMarkup\(p, estimate, chart\)/);
  assert.match(js, /findMarkup\(currentProfile\(\), recommendation\(currentProfile\(\), chart\), chart\)/);
});

test('seller size chart remains accessible when product has no size selector', () => {
  assert.match(js, /var hasChart = !!\(chart && Array\.isArray\(chart\.sizes\) && chart\.sizes\.length\)/);
  assert.match(js, /if \(!sizeControl && !hasChart\) return/);
  assert.match(js, /buybox\.querySelector\('\.shopmore-product-title, h1'\)/);
});

test('size chart tab is handled in capture phase and renders seller chart rows', () => {
  assert.match(js, /addEventListener\('click', onModalClick, true\)/);
  assert.match(js, /profile\.tab === 'chart'\s*\? chartMarkup/);
  assert.match(js, /chartMarkup\(chart && Array\.isArray\(chart\.sizes\) \? chart\.sizes : \[\]\)/);
});

test('size guide action is compact, right-aligned, and has no panel background', () => {
  assert.match(css, /justify-content:flex-end!important/);
  assert.match(css, /background:transparent!important/);
  assert.match(css, /border-radius:0!important/);
  assert.match(css, /font-size:12px!important/);
  assert.match(css, /width:15px!important/);
});
