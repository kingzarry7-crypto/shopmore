const test = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');

const routePath = require.resolve('../api/admin/customers');
const originalLoad = Module._load;
let calls = [];
let profiles = [
  { id: '11111111-1111-4111-8111-111111111111', full_name: 'Ada Okafor', email: 'ada@example.com', phone: '0801', marketing_opt_in: true, role: 'customer', created_at: '2026-10-01T00:00:00Z' },
  { id: '22222222-2222-4222-8222-222222222222', full_name: 'Bola Ayo', email: 'bola@example.com', phone: '0802', marketing_opt_in: false, role: 'customer', created_at: '2026-10-02T00:00:00Z' }
];
let orders = [
  { id: 'order-1', user_id: profiles[0].id, status: 'delivered', payment_status: 'paid', total: 2500, currency: 'NGN', created_at: '2026-10-03T00:00:00Z', order_items: [{ title: 'Bag', quantity: 1, price: 2500 }] },
  { id: 'order-2', user_id: profiles[0].id, status: 'pending', payment_status: 'pending', total: 1000, currency: 'NGN', created_at: '2026-10-04T00:00:00Z', order_items: [{ title: 'Shoes', quantity: 1, price: 1000 }] }
];

Module._load = function (request, parent, isMain) {
  if (request === '../_supabase' && parent && parent.filename === routePath) {
    return {
      json(res, status, payload) { res.statusCode = status; res.payload = payload; return payload; },
      async requireAdmin() { return { user: { id: '99999999-9999-4999-8999-999999999999', email: 'kingzarry7@gmail.com' } }; },
      async supa(path, options = {}) {
        calls.push({ path, options });
        if (path.startsWith('/rest/v1/profiles?')) {
          const rows = profiles.filter(p => p.role === 'customer').filter(p => path.includes('marketing_opt_in.eq.true') ? p.marketing_opt_in : path.includes('marketing_opt_in.eq.false') ? !p.marketing_opt_in : true);
          const range = String(options.headers?.Range || '0-24').split('-').map(Number);
          return { ok: true, headers: { get() { return '0-1/2'; } }, async json() { return rows.slice(range[0], range[1] + 1); } };
        }
        if (path.startsWith('/rest/v1/orders?')) {
          const idMatch = path.match(/user_id=eq\.([^&]+)/);
          const userId = idMatch ? decodeURIComponent(idMatch[1]) : null;
          const rows = orders.filter(o => !userId || o.user_id === userId);
          return { ok: true, async json() { return rows; }, async text() { return JSON.stringify(rows); } };
        }
        throw new Error('Unexpected Supabase path: ' + path);
      }
    };
  }
  return originalLoad.call(this, request, parent, isMain);
};

const handler = require(routePath);
Module._load = originalLoad;

async function call(query = {}) {
  calls = [];
  const req = { method: 'GET', query };
  const res = { status(code) { this.statusCode = code; return this; }, json(payload) { this.payload = payload; return payload; } };
  await handler(req, res);
  return { statusCode: res.statusCode, payload: res.payload, calls };
}

test('customer list is paginated, supports marketing segmentation, and returns purchase aggregates', async () => {
  const result = await call({ offset: '0', limit: '25', segment: 'marketing' });
  assert.equal(result.statusCode, 200);
  assert.equal(result.payload.customers[0].id, profiles[0].id);
  assert.equal(result.payload.customers[0].paidOrderCount, 1);
  assert.equal(result.payload.customers[0].pendingOrderCount, 1);
  assert.equal(result.payload.customers[0].paidSpend, 2500);
  assert.equal(result.payload.total, 2);
  assert.ok(result.calls.some(c => c.path.includes('marketing_opt_in.eq.true')));
  assert.ok(result.calls.some(c => c.options.headers?.Range === '0-24'));
});

test('customer detail returns only that customer profile and complete purchase history', async () => {
  const result = await call({ customerId: profiles[0].id });
  assert.equal(result.statusCode, 200);
  assert.equal(result.payload.customer.id, profiles[0].id);
  assert.equal(result.payload.orders.length, 2);
  assert.equal(result.payload.summary.paidSpend, 2500);
  assert.equal(result.payload.summary.paidOrderCount, 1);
  assert.equal(result.payload.summary.pendingOrderCount, 1);
  assert.ok(result.calls.some(c => c.path.includes('user_id=eq.' + profiles[0].id)));
});

test('invalid customer identifiers and unsupported segments are rejected before database access', async () => {
  const invalid = await call({ customerId: 'not-a-uuid' });
  assert.equal(invalid.statusCode, 400);
  assert.equal(invalid.calls.length, 0);
  const segment = await call({ segment: 'everyone-admins' });
  assert.equal(segment.statusCode, 400);
  assert.equal(segment.calls.length, 0);
});

test('customer endpoint does not expose non-customer profiles', async () => {
  profiles = [...profiles, { id: '33333333-3333-4333-8333-333333333333', role: 'admin', marketing_opt_in: true }];
  const result = await call({ segment: 'all' });
  assert.equal(result.statusCode, 200);
  assert.equal(result.payload.customers.some(p => p.role === 'admin'), false);
});
