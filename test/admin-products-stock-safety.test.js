const test = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');

const routePath = require.resolve('../api/admin/products');
const originalLoad = Module._load;
let calls = [];
Module._load = function (request, parent, isMain) {
  if (request === '../_supabase' && parent && parent.filename === routePath) {
    return {
      json(res, status, payload) { res.statusCode = status; res.payload = payload; return payload; },
      async requireAdmin() { return { user: { id: '11111111-1111-4111-8111-111111111111', email: 'kingzarry7@gmail.com' } }; },
      async supa(path, options = {}) {
        calls.push({ path, options });
        return { ok: true, async json() { return [{ id: 'product-1', active: false }]; } };
      }
    };
  }
  return originalLoad.call(this, request, parent, isMain);
};

const handler = require(routePath);
Module._load = originalLoad;

async function call(body) {
  calls = [];
  const req = { method: 'PATCH', body };
  const res = { status(code) { this.statusCode = code; return this; }, json(payload) { this.payload = payload; return payload; } };
  await handler(req, res);
  return { statusCode: res.statusCode, payload: res.payload, calls };
}

test('ordinary product edits cannot overwrite stock outside the audited inventory action', async () => {
  const result = await call({ id: 'product-1', stock: 999 });
  assert.equal(result.statusCode, 400);
  assert.match(result.payload.error, /audited inventory adjustment/i);
  assert.equal(result.calls.length, 0);
});

test('ordinary product edits cannot bypass the low-stock threshold audit', async () => {
  const result = await call({ id: 'product-1', low_stock_threshold: 0 });
  assert.equal(result.statusCode, 400);
  assert.match(result.payload.error, /audited inventory adjustment/i);
  assert.equal(result.calls.length, 0);
});

test('non-inventory product fields remain editable', async () => {
  const result = await call({ id: 'product-1', active: false });
  assert.equal(result.statusCode, 200);
  assert.equal(result.calls.length, 1);
});
