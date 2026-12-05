const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');

test('push notifications request a vibration pattern on supported devices', () => {
  const worker = read('service-worker.js');
  assert.match(worker, /showNotification\(title, options\)/);
  assert.match(worker, /vibrate:\s*\[180,\s*90,\s*180\]/);
});

test('successful add-to-cart actions play a short synthesized drop sound', () => {
  const html = read('index.html');
  assert.match(html, /function playAddToCartSound\(\)/);
  assert.match(html, /window\.AudioContext\|\|window\.webkitAudioContext/);
  const add = html.slice(html.indexOf('function add(id,n,source){'), html.indexOf('function savedProductCard'));
  assert.match(add, /save\(\);[\s\S]*playAddToCartSound\(\);/);
  assert.match(add, /toast\(p\.title\+" added to cart"\)/);
});
