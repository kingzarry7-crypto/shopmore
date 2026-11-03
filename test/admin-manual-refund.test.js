const test = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');

const routePath = require.resolve('../api/admin/refund-order');
const originalLoad = Module._load;
let rpcArgs;
let rpcCalls = 0;
const admin = { user: { id: '11111111-1111-4111-8111-111111111111', email: 'kingzarry7@gmail.com' } };

Module._load = function (request, parent, isMain) {
  if (request === '../_supabase' && parent && parent.filename === routePath) {
    return {
      json(res, status, payload) { res.statusCode = status; res.payload = payload; return payload; },
      async requireAdmin() { return admin; },
      async supa(path, options = {}) {
        assert.equal(path, '/rest/v1/rpc/record_manual_refund');
        rpcCalls += 1;
        rpcArgs = JSON.parse(options.body || '{}');
        return { ok: true, async json() { return { order_id: rpcArgs.p_order_id, payment_status: 'refunded', refunded_total: rpcArgs.p_amount }; } };
      }
    };
  }
  return originalLoad.call(this, request, parent, isMain);
};
const handler = require(routePath);
Module._load = originalLoad;

async function call(body) {
  rpcArgs = null; rpcCalls = 0;
  const req = { method: 'POST', body };
  const res = { status(code) { this.statusCode = code; return this; }, json(payload) { this.payload = payload; return payload; } };
  await handler(req, res);
  return { statusCode: res.statusCode, payload: res.payload, rpcArgs, rpcCalls };
}
const valid = {
  orderId: '22222222-2222-4222-8222-222222222222',
  amount: 12500,
  currency: 'NGN',
  externalReference: 'OPAY-REFUND-123',
  reason: 'Customer returned the item',
  refundSent: true
};

test('owner records an externally completed refund with actor and evidence fields', async () => {
  const result = await call(valid);
  assert.equal(result.statusCode, 200);
  assert.deepEqual(result.rpcArgs, {
    p_order_id: valid.orderId,
    p_refunded_by: admin.user.id,
    p_amount: 12500,
    p_currency: 'NGN',
    p_external_reference: valid.externalReference,
    p_reason: valid.reason,
    p_refund_sent: true
  });
  assert.equal(result.payload.result.payment_status, 'refunded');
});

test('refund cannot be recorded until owner confirms money was sent', async () => {
  const result = await call({ ...valid, refundSent: false });
  assert.equal(result.statusCode, 400);
  assert.equal(result.rpcCalls, 0);
});

test('refund requires positive amount, NGN, external reference and reason', async () => {
  for (const patch of [{ amount: 0 }, { currency: 'USD' }, { externalReference: ' ' }, { reason: ' ' }]) {
    const result = await call({ ...valid, ...patch });
    assert.equal(result.statusCode, 400);
    assert.equal(result.rpcCalls, 0);
  }
});

test('refund rejects malformed order IDs without a database write', async () => {
  const result = await call({ ...valid, orderId: 'not-a-uuid' });
  assert.equal(result.statusCode, 400);
  assert.equal(result.rpcCalls, 0);
});

test('refund migration keeps immutable owner-only refund records and caps cumulative refunds', () => {
  const fs = require('node:fs');
  const migration = fs.readFileSync(require.resolve('../supabase/migrations/20261103160000_manual_refund_records.sql'), 'utf8');
  assert.match(migration, /create table if not exists public\.order_refunds/i);
  assert.match(migration, /enable row level security/i);
  assert.match(migration, /revoke all on table public\.order_refunds from public, anon, authenticated/i);
  assert.match(migration, /grant select, insert on table public\.order_refunds to service_role/i);
  assert.match(migration, /for update/i);
  assert.match(migration, /p_refund_sent is distinct from true/i);
  assert.match(migration, /v_prior \+ p_amount/i);
  assert.match(migration, /refund exceeds the remaining refundable balance/i);
  assert.match(migration, /payment_status = 'refunded'/i);
  assert.match(migration, /grant execute on function public\.record_manual_refund[\s\S]*to service_role/i);
  assert.match(migration, /revoke all on function public\.record_manual_refund[\s\S]*from authenticated/i);
});

test('owner dashboard exposes refund history and a confirm-before-record form for paid orders', () => {
  const fs = require('node:fs');
  const html = fs.readFileSync(require.resolve('../admin.html'), 'utf8');
  const dashboard = fs.readFileSync(require.resolve('../api/admin/dashboard'), 'utf8');
  assert.match(html, /Refund history/);
  assert.match(html, /data-record-refund/);
  assert.match(html, /I have already sent this money to the customer outside ShopMore/);
  assert.match(html, /outgoing transfer is visible in your account/);
  assert.match(html, /\/api\/admin\/refund-order/);
  assert.match(dashboard, /rest\\/v1\\/order_refunds\\?select=\\*/);\n  assert.match(dashboard, /isMissingRefundTable/);\n});\n