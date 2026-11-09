const test = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');
const fs = require('node:fs');

const routePath = require.resolve('../api/admin/reject-payment');
const originalLoad = Module._load;
let rpcArgs;
let rpcResponse = { ok: true, async json() { return { order_id: '22222222-2222-4222-8222-222222222222', status: 'cancelled', payment_status: 'failed' }; } };
const adminSession = { user: { id: '11111111-1111-4111-8111-111111111111', email: 'owner@shopmore.test' } };

Module._load = function (request, parent, isMain) {
  if (request === '../_supabase' && parent && parent.filename === routePath) {
    return {
      json(res, status, payload) { res.statusCode = status; res.payload = payload; return payload; },
      async requireAdmin() { return adminSession; },
      async supa(path, options = {}) {
        if (path.startsWith('/rest/v1/orders?')) {
          return {
            ok: true,
            async json() {
              return [{
                id: '22222222-2222-4222-8222-222222222222',
                payment_method: 'opay',
                payment_provider: 'opay',
                payment_status: 'pending',
                status: 'pending'
              }];
            }
          };
        }
        assert.equal(path, '/rest/v1/rpc/reject_manual_transfer_payment');
        rpcArgs = JSON.parse(options.body || '{}');
        return rpcResponse;
      }
    };
  }
  return originalLoad.call(this, request, parent, isMain);
};

let handler;
try { handler = require(routePath); } catch (error) { Module._load = originalLoad; throw error; }
Module._load = originalLoad;

async function call(body) {
  rpcArgs = null;
  const req = { method: 'POST', body };
  const res = {};
  await handler(req, res);
  return { statusCode: res.statusCode, payload: res.payload, rpcArgs };
}

test('owner rejection calls atomic cancellation RPC with actor, order and reason', async () => {
  const result = await call({
    orderId: '22222222-2222-4222-8222-222222222222',
    reason: 'Payment not received'
  });
  assert.equal(result.statusCode, 200);
  assert.deepEqual(result.rpcArgs, {
    p_order_id: '22222222-2222-4222-8222-222222222222',
    p_rejected_by: '11111111-1111-4111-8111-111111111111',
    p_rejected_by_email: 'owner@shopmore.test',
    p_reason: 'Payment not received'
  });
  assert.equal(result.payload.result.status, 'cancelled');
  assert.equal(result.payload.result.payment_status, 'failed');
});

test('rejection requires a non-empty reason before touching the database', async () => {
  const result = await call({
    orderId: '22222222-2222-4222-8222-222222222222',
    reason: '   '
  });
  assert.equal(result.statusCode, 400);
  assert.equal(result.rpcArgs, null);
});

test('admin orders UI exposes a separate reject-and-cancel action for submitted pending transfers', () => {
  const admin = fs.readFileSync(require.resolve('../admin.html'), 'utf8');
  assert.match(admin, /data-reject-payment=/);
  assert.match(admin, /Reject payment &amp; cancel order/);
  assert.match(admin, /\/api\/admin\/reject-payment/);
  assert.match(admin, /Payment not received/);
});

test('database rejection is atomic, records reason and actor, releases stock, and messages customer', () => {
  const migration = fs.readFileSync(require.resolve('../supabase/migrations/20261103220000_reject_manual_transfer_payment.sql'), 'utf8');
  assert.match(migration, /create or replace function public\.reject_manual_transfer_payment/i);
  assert.match(migration, /for update/i);
  assert.match(migration, /payment_status\s*=\s*'failed'/i);
  assert.match(migration, /status\s*=\s*'cancelled'/i);
  assert.match(migration, /release_order_stock/i);
  assert.match(migration, /manual_payment_rejections/i);
  assert.match(migration, /insert into public\.messages/i);
  assert.match(migration, /order_status_history/i);
});
