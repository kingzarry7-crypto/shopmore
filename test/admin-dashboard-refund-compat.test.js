const test = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');

const routePath = require.resolve('../api/admin/dashboard');
const originalLoad = Module._load;
let calls;
let responses;
const admin = { user: { id: '11111111-1111-4111-8111-111111111111' } };

Module._load = function (request, parent, isMain) {
  if (request === '../_supabase' && parent && parent.filename === routePath) {
    return {
      json(res, status, payload) { res.statusCode = status; res.payload = payload; return payload; },
      async requireAdmin() { return admin; },
      async supa(path) {
        calls.push(path);
        const response = responses.shift();
        return response;
      }
    };
  }
  if (request === '../../lib/admin-analytics' && parent && parent.filename === routePath) {
    return {
      summarizeAdminData() { return {}; },
      buildProductSalesReport() { return {}; }
    };
  }
  return originalLoad.call(this, request, parent, isMain);
};
const handler = require(routePath);
Module._load = originalLoad;

function response(status, payload) {
  return { ok: status >= 200 && status < 300, status, async text() { return JSON.stringify(payload); } };
}
async function call(queue) {
  calls = [];
  responses = [...queue];
  const req = { method: 'GET', url: '/api/admin/dashboard' };
  const res = {};
  await handler(req, res);
  return { ...res, calls };
}

test('orders load when the optional order_refunds table is not installed yet', async () => {
  const result = await call([
    response(200, [{ id: '22222222-2222-4222-8222-222222222222', order_items: [{ title: 'Bag' }] }]),
    response(404, { code: 'PGRST205', message: "Could not find the table 'public.order_refunds' in the schema cache" }),
    response(200, []),
    response(200, []),
    response(200, [])
  ]);
  assert.equal(result.statusCode, 200);
  assert.equal(result.payload.orders.length, 1);
  assert.deepEqual(result.payload.orders[0].order_refunds, []);
});

test('orders receive refund history when the refund table exists', async () => {
  const refund = { id: 'refund-1', order_id: '22222222-2222-4222-8222-222222222222', amount: 25 };
  const result = await call([
    response(200, [{ id: '22222222-2222-4222-8222-222222222222', order_items: [] }]),
    response(200, [refund]),
    response(200, []),
    response(200, []),
    response(200, [])
  ]);
  assert.equal(result.statusCode, 200);
  assert.deepEqual(result.payload.orders[0].order_refunds, [refund]);
});

test('non-schema refund query failures still fail the dashboard rather than hiding operational errors', async () => {
  const result = await call([
    response(200, [{ id: '22222222-2222-4222-8222-222222222222', order_items: [] }]),
    response(500, { message: 'database unavailable' })
  ]);
  assert.equal(result.statusCode, 500);
  assert.match(result.payload.error, /refunds query failed/);
});
