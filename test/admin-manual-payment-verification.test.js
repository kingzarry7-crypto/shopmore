const test = require('node:test');
const assert = require('node:assert/strict');
const handler = require('../api/admin/verify-payment');

test('manual transfer approval endpoint is permanently disabled', async () => {
  const req = { method: 'POST', body: { orderId: '22222222-2222-4222-8222-222222222222', amountReceived: 12000, currency: 'NGN' } };
  const res = { status(code) { this.statusCode = code; return this; }, json(payload) { this.payload = payload; return payload; } };
  await handler(req, res);
  assert.equal(res.statusCode, 410);
  assert.match(res.payload.error, /only after Flutterwave independently verifies/i);
});
