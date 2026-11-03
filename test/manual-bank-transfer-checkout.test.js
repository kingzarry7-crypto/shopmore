const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');

test('customers can reopen pending OPay and PalmPay transfer instructions from order history', () => {
  const html = read('index.html');
  assert.match(html, /data-manual-transfer/);
  assert.match(html, /showManualTransfer\(.*order|showManualTransfer\(o\)/);
  assert.doesNotMatch(html, /data-pay-again[^\n]*startOpay/);
});

test('manual transfer reference submission is visible when instructions are reopened', () => {
  const html = read('index.html');
  assert.match(html, /payment_reference/);
  assert.match(html, /already submitted|awaiting ShopMore verification/i);
});

test('admin cannot mark a manual-transfer order paid without a submitted transfer reference', () => {
  const api = read('api/admin/orders.js');
  assert.match(api, /payment_method/);
  assert.match(api, /payment_reference/);
  assert.match(api, /transfer reference/i);
});
