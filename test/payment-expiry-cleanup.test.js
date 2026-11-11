const test = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');

const cleanupPath = require.resolve('../api/_cleanup');
const originalLoad = Module._load;
let orderRows;
let calls;
let rpcFails;

Module._load = function (request, parent, isMain) {
  if (parent && parent.filename === cleanupPath && request === './_supabase') {
    return {
      async supa(url, options) {
        calls.push({ url, options: options || {} });
        if (url.startsWith('/rest/v1/orders?')) {
          return { ok: true, async json() { return orderRows; } };
        }
        if (url === '/rest/v1/rpc/expire_pending_order_stock') {
          if (rpcFails) return { ok: false };
          return {
            ok: true,
            async json() { return options.body.includes('order-expired') ? true : false; }
          };
        }
        throw new Error('Unexpected Supabase request: ' + url);
      }
    };
  }
  return originalLoad.call(this, request, parent, isMain);
};

delete require.cache[cleanupPath];
const { cleanupExpiredOrders } = require(cleanupPath);
Module._load = originalLoad;

test('expiry cleanup selects all supported providers and legacy OPay orders', async () => {
  calls = [];
  rpcFails = false;
  orderRows = [{ id: 'order-expired' }, { id: 'order-still-valid' }];
  const result = await cleanupExpiredOrders();
  const select = calls.find(call => call.url.startsWith('/rest/v1/orders?')).url;
  const decoded = decodeURIComponent(select);
  assert.match(select, /payment_status=eq.pending/);
  assert.match(select, /stock_reserved=eq.true/);
  assert.match(decoded, /payment_provider.in.\(opay,palmpay,flutterwave\)/);
  assert.match(decoded, /payment_provider.is.null/);
  assert.match(decoded, /payment_expires_at.lt./);
  assert.doesNotMatch(select, /payment_reference=is.null/);
  assert.equal(result.scanned, 2);
  assert.equal(result.released, 1);
  assert.equal(result.failed, 0);
});

test('expiry cleanup uses the atomic expiry RPC for every candidate', async () => {
  calls = [];
  rpcFails = false;
  orderRows = [{ id: 'order-1' }];
  await cleanupExpiredOrders();
  const rpc = calls.find(call => call.url === '/rest/v1/rpc/expire_pending_order_stock');
  assert.ok(rpc);
  assert.equal(rpc.options.method, 'POST');
  const payload = JSON.parse(rpc.options.body);
  assert.equal(payload.p_order_id, 'order-1');
  assert.ok(payload.p_legacy_cutoff);
});

test('expiry cleanup counts failed atomic RPCs without claiming stock was released', async () => {
  calls = [];
  rpcFails = true;
  orderRows = [{ id: 'order-1' }];
  const result = await cleanupExpiredOrders();
  assert.equal(result.scanned, 1);
  assert.equal(result.released, 0);
  assert.equal(result.failed, 1);
});
