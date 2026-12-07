const test = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');
const routePath = require.resolve('../api/admin/verify-payment');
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

test('retired payment approval endpoint still requires admin authentication', async () => {
  authCalls = 0;
  const req = { method: 'POST', body: { orderId: '22222222-2222-4222-8222-222222222222', amountReceived: 12000, currency: 'NGN' } };
  const res = {};
  await handler(req, res);
  assert.equal(authCalls, 1);
  assert.equal(res.statusCode, 401);
});
