'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');

test('AI Auto Dropshipping is a separate admin workspace from the supplier importer', () => {
  const html = read('admin.html');
  assert.match(html, /data-tab="auto-dropshipping">AI Auto Dropshipping/);
  assert.match(html, /autoDropshippingView\\(\\)/);
  assert.match(html, /bindAutoDropshippingAssistant\\(\\)/);
  assert.match(html, /id="auto-dropshipping-prompt"/);
  assert.match(html, /\\/api\\/admin\\/auto-dropshipping/);
  assert.match(html, /data-cj-load-product=/);
  assert.match(html, /Choose variant &amp; add to review/);
  assert.match(html, /Publish All/);
  assert.match(html, /data-tab="imports">AI Product Importer/);
});

test('AI Auto Dropshipping endpoint is registered and admin protected', () => {
  const server = read('server.js');
  const endpoint = read('api/admin/auto-dropshipping.js');
  assert.match(server, /'\\/api\\/admin\\/auto-dropshipping': '\\.\\/api\\/admin\\/auto-dropshipping\\.js'/);
  assert.match(endpoint, /requireAdmin\\(req, res\\)/);
  assert.match(endpoint, /OPENAI_API_KEY/);
  const cjClient = read('lib/suppliers/cjdropshipping-client.js');
  assert.match(cjClient, /verifiedWarehouse:\\s*1/);
  assert.match(endpoint, /verified_channel_id: 'cj_verified_warehouse'/);
  assert.match(endpoint, /slice\\(0, 3\\)/);
});

test('AI supplier research does not publish products or place supplier orders', () => {
  const endpoint = read('api/admin/auto-dropshipping.js');
  assert.match(endpoint, /published: false/);
  assert.match(endpoint, /supplier_orders_placed: false/);
  assert.match(endpoint, /channel_verified: true/);
  assert.match(endpoint, /eligible_for_private_review_after_live_checks: true/);
  assert.match(endpoint, /verified_channel_policy: \\{ allowlist: \\['cj_verified_warehouse'\\], default: 'deny', unverified_channels_returned: false \\}/);
  assert.match(endpoint, /AliExpress affiliate catalogue results are blocked/);
  assert.doesNotMatch(endpoint, /searchAli\\(/);
  assert.doesNotMatch(endpoint, /product_import_drafts/);
  assert.match(endpoint, /supplier_product_id: cleanText\\(item.id \\|\\| item.pid/);
  assert.doesNotMatch(endpoint, /orders\\?/);
});

test('assistant UI explains that supplier stock and freight require live verification', () => {
  const html = read('admin.html');
  assert.match(html, /exact variant stock and shipping are checked/i);
  assert.match(html, /only CJ verified-warehouse catalogue results are eligible/i);
  assert.match(html, /AliExpress affiliate listings.*blocked/i);
  assert.match(html, /no supplier order is placed/i);
  assert.match(html, /private product review queue/i);
  assert.match(html, /private review queue/i);
});
