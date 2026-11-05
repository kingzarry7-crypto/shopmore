const test = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');

const ordersModulePath = require.resolve('../api/admin/orders');
const originalLoad = Module._load;
let currentOrder;
let capturedPatch;
let capturedRpc;
let capturedRpcPath;
let orderNotification;

Module._load = function (request, parent, isMain) {
  if (request === '../_order-notifications' && parent && parent.filename === ordersModulePath) {
    return { async notifyOrderUpdate(payload) { orderNotification = payload; } };
  }
  if (request === '../_supabase' && parent && parent.filename === ordersModulePath) {
    return {
      json(res, status, payload) {
        res.statusCode = status;
        res.payload = payload;
        return payload;
      },
      async requireAdmin() {
        return { user: { id: '11111111-1111-4111-8111-111111111111', email: 'kingzarry7@gmail.com' } };
      },
      async supa(path, options = {}) {
        if (!options.method) {
          return { ok: true, async json() { return [currentOrder]; } };
        }
        if (path === '/rest/v1/rpc/release_order_stock') return { ok: true, async text() { return ''; } };
        capturedRpcPath = path;
        capturedRpc = JSON.parse(options.body || '{}');
        capturedPatch = capturedRpc;
        return {
          ok: true,
          async json() { return { changed: true, order: { ...currentOrder, status: capturedRpc.p_status } }; }
        };
      }
    };
  }
  return originalLoad.call(this, request, parent, isMain);
};

const handler = require(ordersModulePath);
Module._load = originalLoad;

async function updateOrder(paymentMethod, status, paymentStatus = 'pending') {
  currentOrder = {
    id: 'order-1',
    user_id: '33333333-3333-4333-8333-333333333333',
    tracking_code: 'SM-ORDER-1',
    status: 'pending',
    payment_status: paymentStatus,
    payment_method: 'opay',
    payment_provider: paymentMethod === 'opay' || paymentMethod === 'palmpay' ? paymentMethod : null,
    payment_reference: 'customer-submitted-reference',
    stock_reserved: false
  };
  capturedPatch = null;
  capturedRpc = null;
  capturedRpcPath = null;
  orderNotification = null;
  const req = { method: 'PATCH', body: { id: 'order-1', status } };
  const res = {
    status(code) { this.statusCode = code; return this; },
    json(payload) { this.payload = payload; return payload; }
  };
  await handler(req, res);
  return { statusCode: res.statusCode, payload: res.payload, patch: capturedPatch, rpc: capturedRpc, rpcPath: capturedRpcPath, orderNotification };
}

test('unpaid OPay manual transfer cannot enter processing', async () => {
  const result = await updateOrder('opay', 'processing');
  assert.equal(result.statusCode, 400);
  assert.equal(result.patch, null);
});

test('unpaid PalmPay manual transfer cannot be shipped', async () => {
  const result = await updateOrder('palmpay', 'shipped');
  assert.equal(result.statusCode, 400);
  assert.equal(result.patch, null);
});

test('generic order update cannot mark an order paid', async () => {
  const result = await updateOrder('opay', 'paid');
  assert.equal(result.statusCode, 400);
  assert.equal(result.patch, null);
});

test('fulfilment changes use an atomic history RPC with the authenticated admin identity', async () => {
  const result = await updateOrder('opay', 'processing', 'paid');
  assert.equal(result.statusCode, 200);
  assert.equal(result.rpcPath, '/rest/v1/rpc/update_order_fulfilment_with_history');
  assert.deepEqual(result.rpc, {
    p_order_id: 'order-1',
    p_status: 'processing',
    p_changed_by: '11111111-1111-4111-8111-111111111111',
    p_changed_by_email: 'kingzarry7@gmail.com'
  });
  assert.equal(result.orderNotification.userId, currentOrder.user_id);
  assert.equal(result.orderNotification.title, 'Order status update');
  assert.match(result.orderNotification.body, /SM-ORDER-1 is now being processed/);
});
