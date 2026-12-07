const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');

test('Flutterwave hosted checkout lets the merchant account control enabled payment channels', () => {
  const create = read('api/flutterwave/create.js');
  assert.ok(create.includes("https://api.flutterwave.com/v3/payments"));
  assert.ok(create.includes("currency:'NGN'"));
  assert.ok(create.includes("amount:Number(order.total).toFixed(2)"));
  assert.ok(create.includes("Authorization:'Bearer '+secret"));
  const executable = create.replace(/\/\/[^\n]*/g, '').replace(/\/\*[\s\S]*?\*\//g, '');
  assert.equal(executable.includes('payment_options:'), false);
});

test('redirect verification approves only Flutterwave-confirmed successful NGN payments matching the order', () => {
  const verify = read('api/flutterwave/verify.js');
  assert.ok(verify.includes('verifyTransaction(secret,id)'));
  assert.ok(verify.includes("String(tx.tx_ref||'')!==ref"));
  assert.ok(verify.includes("const txStatus=String(tx.status||'').toLowerCase()"));
  assert.ok(verify.includes("if(txStatus!=='successful')"));
  assert.ok(verify.includes("txStatus==='failed'||txStatus==='cancelled'"));
  assert.ok(verify.includes("String(tx.currency).toUpperCase()!=='NGN'"));
  assert.ok(verify.includes('Number(tx.amount)!==Number(order.total)'));
  assert.ok(verify.includes("payment_status:'paid',status:'paid'"));
  assert.equal(verify.includes('payment_type'), false);
});

test('signed Flutterwave webhook independently verifies the transaction before approving an order', () => {
  const webhook = read('api/flutterwave/webhook.js');
  assert.ok(webhook.includes('validWebhookSignature(req, expected)'));
  assert.ok(webhook.includes('verifyTransaction(secret, data.id)'));
  assert.ok(webhook.includes("const txStatus = String(tx.status || '').toLowerCase()"));
  assert.ok(webhook.includes("if (txStatus !== 'successful')"));
  assert.ok(webhook.includes("txStatus === 'failed' || txStatus === 'cancelled'"));
  assert.ok(webhook.includes("String(tx.currency).toUpperCase() !== 'NGN'"));
  assert.ok(webhook.includes('Number(tx.amount) !== Number(order.total)'));
  assert.equal(webhook.includes('payment_type'), false);
});
