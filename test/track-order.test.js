const test = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');

const routePath = require.resolve('../api/track-order');
const originalLoad = Module._load;
let orderRows;
let historyRows;
let statusHistoryRows;

Module._load = function (request, parent, isMain) {
  if (request === './_supabase' && parent && parent.filename === routePath) {
    return {
      json(res, status, payload) { res.statusCode = status; res.payload = payload; return payload; },
      async supa(path) {
        if (path.includes('order_delivery_history')) return { ok: true, async json() { return historyRows; } };
        if (path.includes('order_status_history')) return { ok: true, async json() { return statusHistoryRows; } };
        return { ok: true, async json() { return orderRows; } };
      }
    };
  }
  return originalLoad.call(this, request, parent, isMain);
};
const handler = require(routePath);
Module._load = originalLoad;

async function call(body, method = 'POST') {
  const req = { method, body, headers: { 'x-forwarded-for': '192.0.2.1' }, socket: {} };
  const res = { status(code) { this.statusCode = code; return this; }, json(payload) { this.payload = payload; return payload; } };
  await handler(req, res);
  return res;
}

test('public tracking requires a valid method, code and phone', async () => {
  assert.equal((await call({}, 'GET')).statusCode, 405);
  assert.equal((await call({ trackingCode: 'bad', phone: '08012345678' })).statusCode, 400);
});

test('tracking lookup verifies phone and returns only safe delivery fields', async () => {
  orderRows = [{
    id: 'order-id', tracking_code: 'SM-2026-A1B2C3D4E5',
    phone: '+2348012345678', created_at: '2026-11-03T10:00:00Z',
    status: 'pending', delivery_status: 'in_transit',
    delivery_courier: 'Local Courier', delivery_tracking_reference: 'COURIER-12',
    delivery_updated_at: '2026-11-03T11:00:00Z', delivered_at: null,
    city: 'Benin City', state: 'Edo', address: 'PRIVATE ADDRESS',
    payment_reference: 'PRIVATE PAYMENT REF', email: 'private@example.com'
  }];
  historyRows = [{ from_status: 'packed', to_status: 'dispatched', courier: 'Local Courier', tracking_reference: 'COURIER-12', delivery_note: 'Parcel collected', changed_at: '2026-11-03T11:00:00Z' }];
  statusHistoryRows = [{ from_status: 'pending', to_status: 'processing', changed_at: '2026-11-03T10:30:00Z' }];
  const wrongPhone = await call({ trackingCode: 'SM-2026-A1B2C3D4E5', phone: '08099999999' });
  assert.equal(wrongPhone.statusCode, 404);
  const result = await call({ trackingCode: ' sm-2026-a1b2c3d4e5 ', phone: '08012345678' });
  assert.equal(result.statusCode, 200);
  assert.equal(result.payload.tracking.deliveryStatus, 'in_transit');
  assert.equal(result.payload.tracking.orderStatus, 'pending');
  assert.equal(result.payload.tracking.orderHistory.length, 1);
  assert.equal(result.payload.tracking.orderHistory[0].to, 'processing');
  assert.equal(result.payload.tracking.history.length, 1);
  assert.equal(JSON.stringify(result.payload).includes('PRIVATE ADDRESS'), false);
  assert.equal(JSON.stringify(result.payload).includes('PRIVATE PAYMENT REF'), false);
  assert.equal(JSON.stringify(result.payload).includes('private@example.com'), false);
});


test('tracking appends a missing delivered milestone after the saved courier stops', async () => {
  orderRows = [{
    id: 'delivered-order', tracking_code: 'SM-2026-B1C2D3E4F5',
    phone: '+2348012345678', created_at: '2026-11-03T10:00:00Z',
    status: 'completed', delivery_status: 'delivered',
    delivery_courier: 'Local Courier', delivery_tracking_reference: 'COURIER-99',
    delivery_location: 'Customer address', delivery_updated_at: '2026-11-03T14:00:00Z',
    delivered_at: '2026-11-03T14:00:00Z', city: 'Lagos', state: 'Lagos'
  }];
  historyRows = [
    { from_status: 'packed', to_status: 'dispatched', courier: 'Local Courier', tracking_reference: 'COURIER-99', delivery_location: 'Warehouse', changed_at: '2026-11-03T11:00:00Z' },
    { from_status: 'dispatched', to_status: 'in_transit', courier: 'Local Courier', tracking_reference: 'COURIER-99', delivery_location: 'Lagos hub', changed_at: '2026-11-03T12:00:00Z' }
  ];
  statusHistoryRows = [];
  const result = await call({ trackingCode: 'SM-2026-B1C2D3E4F5', phone: '08012345678' });
  assert.equal(result.statusCode, 200);
  const events = result.payload.tracking.history;
  assert.deepEqual(events.map(event => event.to), ['dispatched', 'in_transit', 'delivered']);
  assert.equal(events[2].at, '2026-11-03T14:00:00Z');
  assert.equal(events[2].location, 'Customer address');
});
