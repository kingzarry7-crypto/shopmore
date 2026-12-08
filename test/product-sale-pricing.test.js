const test = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');

const routePath = require.resolve('../api/admin/products');
const originalLoad = Module._load;
let writes = [];
Module._load = function (request, parent, isMain) {
  if (request === '../_supabase' && parent && parent.filename === routePath) {
    return {
      json(res, status, payload) { res.statusCode = status; res.payload = payload; return payload; },
      async requireAdmin() { return { user: { id: '11111111-1111-4111-8111-111111111111' } }; },
      async supa(path, options = {}) {
        writes.push({ path, options });
        return { ok: true, async json() { return path.includes('select=price,old_price') ? [{ price: 10000, old_price: 0 }] : [{ id: 'p1', ...JSON.parse(options.body || '{}') }]; } };
      }
    };
  }
  return originalLoad.call(this, request, parent, isMain);
};
const handler = require(routePath);
Module._load = originalLoad;
async function call(method, body) {
  writes = [];
  const req = { method, body };
  const res = { status(code) { this.statusCode = code; return this; }, json(payload) { this.payload = payload; return payload; } };
  await handler(req, res);
  return { statusCode: res.statusCode, payload: res.payload, writes };
}
const base = { title: 'Bag', category: 'Fashion', description: 'A bag', price: 8000, old_price: 10000, stock: 2, shipping_origin: 'nigeria' };

test('new products must explicitly declare their shipping origin', async () => {\n  const { shipping_origin, ...unclassified } = base;\n  const result = await call('POST', unclassified);\n  assert.equal(result.statusCode, 400);\n  assert.match(result.payload.error, /choose whether this product ships from Nigeria or overseas/i);\n  assert.equal(result.writes.length, 0);\n});\ntest('product sale price requires a genuine higher previous price', async () => {
  const result = await call('POST', { ...base, old_price: 7000 });
  assert.equal(result.statusCode, 400);
  assert.match(result.payload.error, /old price.*greater than.*sale price/i);
  assert.equal(result.writes.length, 0);
});
test('product sale price accepts a higher previous price', async () => {
  const result = await call('POST', base);
  assert.equal(result.statusCode, 201);
  assert.equal(result.payload.product.old_price, 10000);
});
test('product update rejects negative old prices after reading current pricing', async () => {
  const result = await call('PATCH', { id: 'p1', old_price: -5 });
  assert.equal(result.statusCode, 400);
  assert.equal(result.writes.length, 1);
  assert.match(result.writes[0].path, /select=price,old_price/);
  assert.equal(result.writes[0].options.method || 'GET', 'GET');
});
