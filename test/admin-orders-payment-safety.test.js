const test = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');

const ordersModulePath = require.resolve('../api/admin/orders');
const originalLoad = Module._load;
let currentOrder;
let capturedPatch;

Module._load = function (request, parent, isMain) {
  if (request === '../_supabase' && parent && parent.filename === ordersModulePath) {
    return {
      json(res, status, payload) {
        res.statusCode = status;
        res.payload = payload;
        return payload;
      },
      async requireAdmin() {
        return { user: { email: 'kingzarry7@gmail.com' } };
      },
      async supa(_path, options = {}) {
        if (!options.method) {
          return { ok: true, async json() { return [currentOrder]; } };
        }
        capturedPatch = JSON.parse(options.body || '{}');
        return {
          ok: true,
          async json() { return [{ ...currentOrder, ...capturedPatch }]; }
        };
      }
    };
  }
  return originalLoad.call(this, request, parent, isMain);
};

const handler = require(ordersModulePath);
Module._load = originalLoad;

async function updateOrder(paymentMethod, status) {
  currentOrder = {
    id: 'order-1',
    status: 'pending',
    payment_status: 'pending',
    payment_method: paymentMethod,
    payment_reference: 'customer-submitted-reference',
    stock_reserved: false
  };
  capturedPatch = null;
  const req = { method: 'PATCH', body: { id: 'order-1', status } };
  const res = {
    status(code) { this.statusCode = code; return this; },
    json(payload) { this.payload = payload; return payload; }
  };
  await handler(req, res);
  return { statusCode: res.statusCode, payload: res.payload, patch: capturedPatch };
}

test('fulfilment transition never confirms an OPay manual transfer', async () => {
  const result = await updateOrder('opay', 'processing');
  assert.equal(result.statusCode, 200);
  assert.deepEqual(result.patch, { status: 'processing' });
  assert.equal(result.payload.order.payment_status, 'pending');
});

test('fulfilment transition never confirms a PalmPay manual transfer', async () => {
  const result = await updateOrder('palmpay', 'shipped');
  assert.equal(result.statusCode, 200);
  assert.deepEqual(result.patch, { status: 'shipped' });
  assert.equal(result.payload.order.payment_status, 'pending');
});

test('generic order update cannot mark an order paid', async () => {
  const result = await updateOrder('opay', 'paid');
  assert.equal(result.statusCode, 400);
  assert.equal(result.patch, null);
});
