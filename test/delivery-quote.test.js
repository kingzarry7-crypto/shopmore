const test = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');

const routePath = require.resolve('../api/delivery-quote');
const originalLoad = Module._load;
let calls = [];
const quote = { delivery_fee: 2000, delivery_method: 'Local delivery', estimated_delivery: 'Local items: within 72 hours', delivery_breakdown: [] };
Module._load = function (request, parent, isMain) {
  if (request === './_supabase' && parent && parent.filename === routePath) {
    return {
      json(res, status, payload) { res.statusCode = status; res.payload = payload; return payload; },
      async supa(path, options) {
        calls.push({ path, options });
        if (path.includes('/rest/v1/products?')) {
          return { ok: true, async json() { return [{ id: 'p1', title: 'Bag', price: 4150 }, { id: 'p2', title: 'Shoes', price: 3000 }]; } };
        }
        if (path.includes('/rest/v1/product_variants?')) {
          return { ok: true, async json() { return []; } };
        }
        return { ok: true, async json() { return quote; }, async text() { return ''; } };
      }
    };
  }
  return originalLoad.call(this, request, parent, isMain);
};
const handler = require(routePath);
Module._load = originalLoad;

async function call(method, body) {
  calls = [];
  const req = { method, body };
  const res = { status(code) { this.statusCode = code; return this; }, json(payload) { this.payload = payload; return payload; } };
  await handler(req, res);
  return { statusCode: res.statusCode, payload: res.payload, calls };
}

test('delivery quote verifies prices and sends unique product IDs to the existing quote RPC', async () => {
  const result = await call('POST', {
    items: [{ product_id: 'p1', quantity: 1 }, { product_id: 'p1', quantity: 1 }, { product_id: 'p2', quantity: 2 }],
    city: 'Ikeja',
    state: 'Lagos',
    subtotal: 1
  });
  assert.equal(result.statusCode, 200);
  assert.equal(result.payload.quote.delivery_fee, 2000);
  assert.equal(result.payload.verified_subtotal, 14300);
  assert.equal(result.calls.length, 3);
  assert.match(result.calls[2].path, /rpc\/calculate_shopmore_delivery_quote/);
  const payload = JSON.parse(result.calls[2].options.body);
  assert.deepEqual(payload.p_items, [{ product_id: 'p1' }, { product_id: 'p2' }]);
  assert.equal(payload.p_city, 'Ikeja');
  assert.equal(payload.p_state, 'Lagos');
  assert.equal(payload.p_subtotal, 14300);
});

test('delivery quote rejects missing location and invalid product lists before querying', async () => {
  const missingLocation = await call('POST', { items: [{ product_id: 'p1', quantity: 1 }], city: '', state: 'Lagos' });
  assert.equal(missingLocation.statusCode, 400);
  assert.equal(missingLocation.calls.length, 0);
  const missingItems = await call('POST', { items: [], city: 'Ikeja', state: 'Lagos' });
  assert.equal(missingItems.statusCode, 400);
  assert.equal(missingItems.calls.length, 0);
});

test('delivery quote endpoint rejects unsupported methods', async () => {
  const result = await call('GET', {});
  assert.equal(result.statusCode, 405);
  assert.equal(result.calls.length, 0);
});
