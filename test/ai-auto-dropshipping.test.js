'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');

test('AI Auto Dropshipping is a separate admin workspace from the supplier importer', () => {
  const html = read('admin.html');
  assert.match(html, /data-tab="auto-dropshipping">AI Auto Dropshipping/);
  assert.match(html, /autoDropshippingView\(\)/);
  assert.match(html, /bindAutoDropshippingAssistant\(\)/);
  assert.match(html, /id="auto-dropshipping-prompt"/);
  assert.match(html, /\/api\/admin\/auto-dropshipping/);
  assert.match(html, /data-tab="imports">AI Product Importer/);
});

test('AI Auto Dropshipping endpoint is registered and admin protected', () => {
  const server = read('server.js');
  const endpoint = read('api/admin/auto-dropshipping.js');
  assert.match(server, /'\/api\/admin\/auto-dropshipping': '\.\/api\/admin\/auto-dropshipping\.js'/);
  assert.match(endpoint, /requireAdmin\(req, res\)/);
  assert.match(endpoint, /OPENAI_API_KEY/);
  assert.match(endpoint, /slice\(0, 3\)/);
});

test('AI supplier research does not publish products or place supplier orders', () => {
  const endpoint = read('api/admin/auto-dropshipping.js');
  assert.match(endpoint, /published: false/);
  assert.match(endpoint, /supplier_orders_placed: false/);
  assert.match(endpoint, /stock_verified: false/);
  assert.match(endpoint, /shipping_verified: false/);
  assert.doesNotMatch(endpoint, /product_import_drafts/);
  assert.doesNotMatch(endpoint, /orders\?/);
});

test('assistant UI explains that supplier stock and freight require live verification', () => {
  const html = read('admin.html');
  assert.match(html, /variant stock and shipping still require a live product check/i);
  assert.match(html, /does not place supplier orders/i);
  assert.match(html, /private review queue/i);
});
