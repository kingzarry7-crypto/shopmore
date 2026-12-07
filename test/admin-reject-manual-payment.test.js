const test = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');
const fs = require('node:fs');
const routePath = require.resolve('../api/admin/reject-payment');
const originalLoad = Module._load;
let authCalls = 0;
Module._load = function (request, parent, isMain) {
  if (request === '../_supabase' && parent && parent.filename === routePath) {
    const json = (res, status, payload) => { res.statusCode = status; res.payload = payload; return payload; };
    return { json, async requireAdmin(req, res) { authCalls += 1; json(res, 401, { error: 'Admin access required' }); return null; } };
  }
  return originalLoad.call(this, request, parent, isMain);
};
const handler = require(routePath);
Module._load = originalLoad;

test('retired payment rejection endpoint still requires admin authentication', async () => {
  authCalls = 0;
  const req = { method: 'POST', body: { orderId: '22222222-2222-4222-8222-222222222222', reason: 'Payment not received' } };
  const res = {};
  await handler(req, res);
  assert.equal(authCalls, 1);
  assert.equal(res.statusCode, 401);
});

test('admin orders UI has no manual payment approve or reject controls', () => {
  const admin = fs.readFileSync(require.resolve('../admin.html'), 'utf8');
  assert.doesNotMatch(admin, /data-verify-payment|data-reject-payment|Verify funds &amp; mark paid|Reject payment &amp; cancel order/);
});
