const test = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');

const routePath = require.resolve('../api/admin/order-activity');
const originalLoad = Module._load;
let calls = [];
let rowsByTable = {
  orders: [{ id: '22222222-2222-4222-8222-222222222222' }],
  admin_order_notes: [{ id: 'note-1', note: 'Call customer before dispatch', created_by_email: 'kingzarry7@gmail.com' }],
  order_status_history: [{ id: 'history-1', from_status: 'pending', to_status: 'processing' }]
};
let adminSession = { user: { id: '11111111-1111-4111-8111-111111111111', email: 'kingzarry7@gmail.com' } };

Module._load = function (request, parent, isMain) {
  if (request === '../_supabase' && parent && parent.filename === routePath) {
    return {
      json(res, status, payload) { res.statusCode = status; res.payload = payload; return payload; },
      async requireAdmin() { return adminSession; },
      async supa(path, options = {}) {
        calls.push({ path, options });
        if (path.startsWith('/rest/v1/orders?')) return { ok: true, async json() { return rowsByTable.orders; } };
        if (path.startsWith('/rest/v1/admin_order_notes')) {
          if (options.method === 'POST') return { ok: true, async json() { return [{ id: 'note-2', ...JSON.parse(options.body) }]; } };
          return { ok: true, async json() { return rowsByTable.admin_order_notes; } };
        }
        if (path.startsWith('/rest/v1/order_status_history?')) return { ok: true, async json() { return rowsByTable.order_status_history; } };
        throw new Error('Unexpected Supabase path: ' + path);
      }
    };
  }
  return originalLoad.call(this, request, parent, isMain);
};

const handler = require(routePath);
Module._load = originalLoad;

async function call(method, query, body) {
  calls = [];
  const req = { method, query: query || {}, body: body || {} };
  const res = {
    status(code) { this.statusCode = code; return this; },
    json(payload) { this.payload = payload; return payload; }
  };
  await handler(req, res);
  return { statusCode: res.statusCode, payload: res.payload, calls };
}

const orderId = '22222222-2222-4222-8222-222222222222';

test('owner can retrieve private notes and fulfilment history for one order', async () => {
  const result = await call('GET', { orderId });
  assert.equal(result.statusCode, 200);
  assert.equal(result.payload.notes[0].note, 'Call customer before dispatch');
  assert.equal(result.payload.history[0].to_status, 'processing');
  assert.ok(result.calls.some(call => call.path.startsWith('/rest/v1/admin_order_notes?')));
  assert.ok(result.calls.some(call => call.path.startsWith('/rest/v1/order_status_history?')));
});

test('owner note is stored with authenticated admin identity and email', async () => {
  const result = await call('POST', { orderId }, { note: 'Confirm dispatch window' });
  assert.equal(result.statusCode, 201);
  const insert = result.calls.find(call => call.path.startsWith('/rest/v1/admin_order_notes'));
  assert.ok(insert);
  assert.equal(insert.options.method, 'POST');
  const payload = JSON.parse(insert.options.body);
  assert.equal(payload.order_id, orderId);
  assert.equal(payload.created_by, adminSession.user.id);
  assert.equal(payload.created_by_email, adminSession.user.email);
  assert.equal(payload.note, 'Confirm dispatch window');
});

test('blank and oversized notes are rejected without database writes', async () => {
  const blank = await call('POST', { orderId }, { note: '   ' });
  assert.equal(blank.statusCode, 400);
  assert.equal(blank.calls.some(call => call.options.method === 'POST'), false);
  const long = await call('POST', { orderId }, { note: 'x'.repeat(4001) });
  assert.equal(long.statusCode, 400);
  assert.equal(long.calls.some(call => call.options.method === 'POST'), false);
});

test('invalid order identifiers are rejected before database access', async () => {
  const result = await call('GET', { orderId: 'not-a-uuid' });
  assert.equal(result.statusCode, 400);
  assert.equal(result.calls.length, 0);
});
