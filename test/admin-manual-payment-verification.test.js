const test = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');

const routePath = require.resolve('../api/admin/verify-payment');
const originalLoad = Module._load;
let rpcArgs;
let adminSession = { user: { id: '11111111-1111-4111-8111-111111111111', email: 'kingzarry7@gmail.com' } };
let rpcResponse = { ok: true, async json() { return { order_id: '22222222-2222-4222-8222-222222222222', payment_status: 'paid' }; } };

Module._load = function (request, parent, isMain) {
  if (request === '../_supabase' && parent && parent.filename === routePath) {
    return {
      json(res, status, payload) { res.statusCode = status; res.payload = payload; return payload; },
      async requireAdmin() { return adminSession; },
      async supa(path, options = {}) {
        assert.equal(path, '/rest/v1/rpc/verify_manual_transfer_payment');
        rpcArgs = JSON.parse(options.body || '{}');
        return rpcResponse;
      }
    };
  }
  return originalLoad.call(this, request, parent, isMain);
};

const handler = require(routePath);
Module._load = originalLoad;

async function call(body) {
  rpcArgs = null;
  const req = { method: 'POST', body };
  const res = {
    status(code) { this.statusCode = code; return this; },
    json(payload) { this.payload = payload; return payload; }
  };
  await handler(req, res);
  return { statusCode: res.statusCode, payload: res.payload, rpcArgs };
}

test('owner verification sends actor, order, exact amount and NGN to atomic database action', async () => {
  const result = await call({
    orderId: '22222222-2222-4222-8222-222222222222',
    amountReceived: 12500,
    currency: 'NGN'
  });
  assert.equal(result.statusCode, 200);
  assert.deepEqual(result.rpcArgs, {
    p_order_id: '22222222-2222-4222-8222-222222222222',
    p_verified_by: '11111111-1111-4111-8111-111111111111',
    p_amount_received: 12500,
    p_currency: 'NGN'
  });
  assert.equal(result.payload.result.payment_status, 'paid');
});

test('verification rejects invalid amount before calling database', async () => {
  const result = await call({
    orderId: '22222222-2222-4222-8222-222222222222',
    amountReceived: 0,
    currency: 'NGN'
  });
  assert.equal(result.statusCode, 400);
  assert.equal(result.rpcArgs, null);
});

test('verification rejects non-NGN currency before calling database', async () => {
  const result = await call({
    orderId: '22222222-2222-4222-8222-222222222222',
    amountReceived: 12500,
    currency: 'USD'
  });
  assert.equal(result.statusCode, 400);
  assert.equal(result.rpcArgs, null);
});
