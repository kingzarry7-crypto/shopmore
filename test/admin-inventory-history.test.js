const test = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');

const routePath = require.resolve('../api/admin/inventory-history');
const originalLoad = Module._load;
let queriedPath;
Module._load = function (request, parent, isMain) {
  if (request === '../_supabase' && parent && parent.filename === routePath) {
    return {
      json(res, status, payload) { res.statusCode = status; res.payload = payload; return payload; },
      async requireAdmin() { return { user: { id: '11111111-1111-4111-8111-111111111111', email: 'kingzarry7@gmail.com' } }; },
      async supa(path) {
        queriedPath = path;
        return { ok: true, async json() { return [{ id: 'adjustment-1', quantity_delta: 3, new_stock: 8 }]; } };
      }
    };
  }
  return originalLoad.call(this, request, parent, isMain);
};

const handler = require(routePath);
Module._load = originalLoad;

async function call(method, productId) {
  queriedPath = null;
  const req = { method, query: productId === undefined ? {} : { productId } };
  const res = { status(code) { this.statusCode = code; return this; }, json(payload) { this.payload = payload; return payload; } };
  await handler(req, res);
  return { statusCode: res.statusCode, payload: res.payload, queriedPath };
}

test('owner can retrieve the latest inventory adjustment audit entries for a product', async () => {
  const result = await call('GET', 'product-1');
  assert.equal(result.statusCode, 200);
  assert.equal(result.payload.adjustments[0].quantity_delta, 3);
  assert.match(result.queriedPath, /product_id=eq.product-1/);
  assert.match(result.queriedPath, /limit=25/);
});

test('inventory history requires a product ID and GET method', async () => {
  const missing = await call('GET');
  assert.equal(missing.statusCode, 400);
  assert.equal(missing.queriedPath, null);
  const wrongMethod = await call('POST', 'product-1');
  assert.equal(wrongMethod.statusCode, 405);
  assert.equal(wrongMethod.queriedPath, null);
});
