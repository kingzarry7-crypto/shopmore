const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');

test('Flutterwave hosted checkout lets the merchant account control enabled payment channels', () => {
  const create = read('api/flutterwave/create.js');
  assert.match(create, /https:\/\/api\.flutterwave\.com\/v3\/payments/);
  assert.match(create, /currency:'NGN'/);
  assert.match(create, /amount:Number\(order\.total\)\.toFixed\(2\)/);
  assert.match(create, /Authorization:'Bearer '\+secret/);
  assert.doesNotMatch(create, /\\bpayment_options\\s*:/);
});

test('redirect verification approves only Flutterwave-confirmed successful NGN payments matching the order', () => {
  const verify = read('api/flutterwave/verify.js');
  assert.match(verify, /verifyTransaction\(secret,id\)/);
  assert.match(verify, /String\(tx\.tx_ref\|\|''\)!==ref/);
  assert.match(verify, /String\(tx\.status\)\.toLowerCase\(\)!=='successful'/);
  assert.match(verify, /String\(tx\.currency\)\.toUpperCase\(\)!=='NGN'/);
  assert.match(verify, /Number\(tx\.amount\)!==Number\(order\.total\)/);
  assert.match(verify, /payment_status:'paid',status:'paid'/);
  assert.doesNotMatch(verify, /payment_type/);
});

test('signed Flutterwave webhook independently verifies the transaction before approving an order', () => {
  const webhook = read('api/flutterwave/webhook.js');
  assert.match(webhook, /validWebhookSignature\(req, expected\)/);
  assert.match(webhook, /verifyTransaction\(secret, data\.id\)/);
  assert.match(webhook, /String\(tx\.status\)\.toLowerCase\(\)!=='successful'/);
  assert.match(webhook, /String\(tx\.currency\)\.toUpperCase\(\)!=='NGN'/);
  assert.match(webhook, /Number\(tx\.amount\) !== Number\(order\.total\)/);
  assert.doesNotMatch(webhook, /payment_type/);
});
