const test = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');

const routePath = require.resolve('../api/admin/delivery');
const originalLoad = Module._load;
let order;
let rpcCall;
let rpcPath;
let orderNotification;

Module._load = function (request, parent, isMain) {
  if (request === '../_order-notifications' && parent && parent.filename === routePath) {
    return { async notifyOrderUpdate(payload) { orderNotification = payload; } };
  }
  if (request === '../_supabase' && parent && parent.filename === routePath) {
    return {
      json(res, status, payload) { res.statusCode = status; res.payload = payload; return payload; },
      async requireAdmin() { return { user: { id: '11111111-1111-4111-8111-111111111111', email: 'kingzarry7@gmail.com' } }; },
      async supa(path, options = {}) {
        if (!options.method) return { ok: true, async json() { return [order]; } };
        rpcPath = path;
        rpcCall = JSON.parse(options.body || '{}');
        return { ok: true, async json() { return { changed: true, delivery_status: rpcCall.p_delivery_status }; } };
      }
    };
  }
  return originalLoad.call(this, request, parent, isMain);
};

const handler = require(routePath);
Module._load = originalLoad;

async function update(body, method = 'PATCH', overrides = {}) {
  order = {
    id: '22222222-2222-4222-8222-222222222222',
    user_id: '33333333-3333-4333-8333-333333333333',
    tracking_code: 'SM-TRACK-123',
    payment_method: 'cod',
    payment_provider: null,
    payment_status: 'pending',
    delivery_status: 'not_started',
    ...overrides
  };
  rpcCall = null;
  rpcPath = null;
  orderNotification = null;
  const req = { method, body: { orderId: order.id, ...body } };
  const res = { status(code) { this.statusCode = code; return this; }, json(payload) { this.payload = payload; return payload; } };
  await handler(req, res);
  return { statusCode: res.statusCode, payload: res.payload, rpcPath, rpc: rpcCall, orderNotification };
}

test('delivery endpoint rejects unsupported methods and invalid states', async () => {
  const method = await update({ deliveryStatus: 'teleported' }, 'POST');
  assert.equal(method.statusCode, 405);
  const invalid = await update({ deliveryStatus: 'teleported' });
  assert.equal(invalid.statusCode, 400);
  assert.equal(invalid.rpc, null);
});

test('dispatch requires a courier name', async () => {
  const result = await update({ deliveryStatus: 'dispatched' });
  assert.equal(result.statusCode, 400);
  assert.match(result.payload.error, /courier/i);
  assert.equal(result.rpc, null);
});

test('failed delivery requires a reason', async () => {
  const result = await update({ deliveryStatus: 'failed_delivery', courier: 'Local courier' });
  assert.equal(result.statusCode, 400);
  assert.match(result.payload.error, /failure reason/i);
  assert.equal(result.rpc, null);
});

test('unpaid manual transfer cannot be dispatched', async () => {
  order.payment_method = 'opay';
  order.payment_provider = 'palmpay';
  const result = await update({ deliveryStatus: 'dispatched', courier: 'Local courier' }, 'PATCH', {
    payment_method: 'opay', payment_provider: 'palmpay', payment_status: 'pending'
  });
  assert.equal(result.statusCode, 409);
  assert.match(result.payload.error, /verify.*transfer/i);
  assert.equal(result.rpc, null);
});

test('valid delivery updates call the atomic history RPC with the authenticated admin', async () => {
  const result = await update({
    deliveryStatus: 'dispatched',
    courier: 'Local courier',
    trackingReference: 'TRK-1001',
    deliveryNote: 'Parcel handed to courier'
  });
  assert.equal(result.statusCode, 200);
  assert.equal(result.rpcPath, '/rest/v1/rpc/update_order_delivery_with_location_and_history');
  assert.deepEqual(result.rpc, {
    p_order_id: order.id,
    p_delivery_status: 'dispatched',
    p_courier: 'Local courier',
    p_tracking_reference: 'TRK-1001',
    p_delivery_note: 'Parcel handed to courier',
    p_failure_reason: null,
    p_return_reason: null,
    p_current_location: null,
    p_changed_by: '11111111-1111-4111-8111-111111111111',
    p_changed_by_email: 'kingzarry7@gmail.com'
  });
  assert.equal(result.orderNotification.userId, order.user_id);
  assert.equal(result.orderNotification.title, 'Order delivery update');
  assert.match(result.orderNotification.body, /SM-TRACK-123 is now dispatched/);
  assert.match(result.orderNotification.body, /TRK-1001/);
});

test('admin can record a named custom stop without changing the delivery stage', async () => {
  const result = await update({
    deliveryStatus: 'in_transit',
    courier: 'Local courier',
    currentLocation: 'Custom stop: Aba sorting centre'
  }, 'PATCH', { delivery_status: 'in_transit', delivery_courier: 'Local courier' });
  assert.equal(result.statusCode, 200);
  assert.equal(result.rpc.p_current_location, 'Custom stop: Aba sorting centre');
  assert.match(result.orderNotification.body, /Current location: Custom stop: Aba sorting centre/);
});
