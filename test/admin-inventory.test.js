const test = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');

const routePath = require.resolve('../api/admin/inventory');
const originalLoad = Module._load;
let rpcArgs;
let rpcPath;
let adminSession = { user: { id: '11111111-1111-4111-8111-111111111111', email: 'kingzarry7@gmail.com' } };
let rpcResponse = { ok: true, async json() { return { product_id: 'product-1', previous_stock: 8, quantity_delta: -2, new_stock: 6, previous_low_stock_threshold: 5, new_low_stock_threshold: 5 }; } };

Module._load = function (request, parent, isMain) {
  if (request === '../_supabase' && parent && parent.filename === routePath) {
    return {
      json(res, status, payload) { res.statusCode = status; res.payload = payload; return payload; },
      async requireAdmin() { return adminSession; },
      async supa(path, options = {}) {
        rpcPath = path;
        rpcArgs = JSON.parse(options.body || '{}');
        return rpcResponse;
      }
    };
  }
  return originalLoad.call(this, request, parent, isMain);
};

const handler = require(routePath);
Module._load = originalLoad;

async function call(method, body) {
  rpcArgs = null;
  rpcPath = null;
  const req = { method, body };
  const res = {
    status(code) { this.statusCode = code; return this; },
    json(payload) { this.payload = payload; return payload; }
  };
  await handler(req, res);
  return { statusCode: res.statusCode, payload: res.payload, rpcArgs, rpcPath };
}

test('owner stock adjustment uses atomic inventory RPC and records admin identity and reason', async () => {
  const result = await call('POST', {
    productId: 'product-1',
    quantityDelta: -2,
    reason: 'Damaged items removed',
    lowStockThreshold: 5
  });
  assert.equal(result.statusCode, 200);
  assert.equal(result.rpcPath, '/rest/v1/rpc/adjust_product_inventory');
  assert.deepEqual(result.rpcArgs, {
    p_product_id: 'product-1',
    p_quantity_delta: -2,
    p_low_stock_threshold: 5,
    p_reason: 'Damaged items removed',
    p_adjusted_by: '11111111-1111-4111-8111-111111111111',
    p_adjusted_by_email: 'kingzarry7@gmail.com'
  });
  assert.equal(result.payload.result.new_stock, 6);
});

test('inventory adjustment rejects fractional, zero, and non-numeric stock changes', async () => {
  for (const [quantityDelta, lowStockThreshold] of [[0, undefined], [1.5, 5], ['NaN', 5]]) {
    const body = { productId: 'product-1', quantityDelta, reason: 'Stock count correction' };
    if (lowStockThreshold !== undefined) body.lowStockThreshold = lowStockThreshold;
    const result = await call('POST', body);
    assert.equal(result.statusCode, 400);
    assert.equal(result.rpcArgs, null);
  }
});

test('inventory adjustment requires a bounded reason and valid threshold', async () => {
  const blank = await call('POST', { productId: 'product-1', quantityDelta: 1, reason: ' ', lowStockThreshold: 5 });
  assert.equal(blank.statusCode, 400);
  assert.equal(blank.rpcArgs, null);
  const invalidThreshold = await call('POST', { productId: 'product-1', quantityDelta: 1, reason: 'Restock', lowStockThreshold: -1 });
  assert.equal(invalidThreshold.statusCode, 400);
  assert.equal(invalidThreshold.rpcArgs, null);
});

test('inventory route rejects non-POST methods', async () => {
  const result = await call('GET', {});
  assert.equal(result.statusCode, 405);
  assert.equal(result.rpcArgs, null);
});
