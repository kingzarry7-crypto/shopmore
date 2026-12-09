'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');

test('AI Auto Dropshipping is a separate admin workspace and uses the manual CJ review flow', () => {
  const html = read('admin.html');
  assert.ok(html.includes('data-tab="auto-dropshipping">AI Auto Dropshipping'));
  assert.ok(html.includes('autoDropshippingView()'));
  assert.ok(html.includes('bindAutoDropshippingAssistant()'));
  assert.ok(html.includes('id="auto-dropshipping-prompt"'));
  assert.ok(html.includes('/api/admin/auto-dropshipping'));
  assert.ok(html.includes('data-cj-load-product='));
  assert.ok(html.includes('Choose variant &amp; add to review'));
  assert.ok(html.includes('Publish All'));
  assert.ok(html.includes('data-tab="imports">AI Product Importer'));
});

test('AI Auto Dropshipping endpoint is registered and admin protected', () => {
  const server = read('server.js');
  const endpoint = read('api/admin/auto-dropshipping.js');
  assert.ok(server.includes("'/api/admin/auto-dropshipping': './api/admin/auto-dropshipping.js'"));
  assert.ok(endpoint.includes('requireAdmin(req, res)'));
  assert.ok(endpoint.includes('OPENAI_API_KEY'));
  const cjClient = read('lib/suppliers/cjdropshipping-client.js');
  assert.ok(cjClient.includes('verifiedWarehouse: 1'));
  assert.ok(endpoint.includes("verified_channel_id: 'cj_verified_warehouse'"));
  assert.ok(endpoint.includes('slice(0, 3)'));
});

test('AI supplier research is fail-closed and never publishes or places supplier orders', () => {
  const endpoint = read('api/admin/auto-dropshipping.js');
  assert.ok(endpoint.includes('published: false'));
  assert.ok(endpoint.includes('supplier_orders_placed: false'));
  assert.ok(endpoint.includes('channel_verified: true'));
  assert.ok(endpoint.includes('eligible_for_private_review_after_live_checks: true'));
  assert.ok(endpoint.includes("allowlist: ['cj_verified_warehouse']"));
  assert.ok(endpoint.includes('AliExpress affiliate catalogue results are blocked'));
  assert.ok(!endpoint.includes('searchAli('));
  assert.ok(!endpoint.includes('product_import_drafts'));
  assert.ok(endpoint.includes('item.id || item.pid || item.productId'));
  assert.ok(!endpoint.includes('orders?'));
});

test('assistant UI explains live stock and freight checks and manual review', () => {
  const html = read('admin.html');
  assert.match(html, /exact variant stock and shipping are checked/i);
  assert.match(html, /only CJ verified-warehouse catalogue results are eligible/i);
  assert.match(html, /AliExpress affiliate listings.*blocked/i);
  assert.match(html, /no supplier order is placed/i);
  assert.match(html, /private product review queue/i);
  assert.match(html, /private review queue/i);
});
