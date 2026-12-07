const test = require('node:test');
const assert = require('node:assert/strict');
const handler = require('../api/admin/reject-payment');
const fs = require('node:fs');

test('manual transfer rejection endpoint is permanently disabled', async () => {
  const req = { method: 'POST', body: { orderId: '22222222-2222-4222-8222-222222222222', reason: 'Payment not received' } };
  const res = { status(code) { this.statusCode = code; return this; }, json(payload) { this.payload = payload; return payload; } };
  await handler(req, res);
  assert.equal(res.statusCode, 410);
  assert.match(res.payload.error, /no longer part of checkout/i);
});

test('admin orders UI has no manual transfer approve or reject controls', () => {
  const admin = fs.readFileSync(require.resolve('../admin.html'), 'utf8');
  assert.doesNotMatch(admin, /data-verify-payment|data-reject-payment|Verify funds &amp; mark paid|Reject payment &amp; cancel order/);
});
