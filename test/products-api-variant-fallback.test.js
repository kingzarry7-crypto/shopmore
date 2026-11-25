const { test } = require('node:test');
const assert = require('node:assert/strict');

process.env.SUPABASE_URL = 'https://shopmore-test.supabase.co';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-service-key';

const handler = require('../api/products');

function response(status, body) {
  return { ok: status >= 200 && status < 300, status, async json() { return body; } };
}

test('catalog still returns active products when the optional variants table is unavailable', async () => {
  const originalFetch = global.fetch;
  const calls = [];
  global.fetch = async url => {
    const parsed = new URL(url);
    calls.push(parsed.pathname);
    if (parsed.pathname === '/rest/v1/products') {
      return response(200, [{
        id: 'product-1',
        slug: 'classic-shirt',
        title: 'Classic Shirt',
        price: 12000,
        stock: 5,
        options: ['S', 'M', 'L']
      }]);
    }
    if (parsed.pathname === '/rest/v1/product_variants') {
      return response(404, { message: 'relation product_variants does not exist' });
    }
    if (parsed.pathname === '/rest/v1/orders') return response(200, []);
    throw new Error('Unexpected Supabase request: ' + parsed.pathname);
  };

  const result = {
    statusCode: 200,
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; }
  };

  try {
    await handler({ method: 'GET', headers: {} }, result);
    assert.equal(result.statusCode, 200);
    assert.equal(result.body.products.length, 1);
    assert.equal(result.body.products[0].title, 'Classic Shirt');
    assert.deepEqual(result.body.products[0].options, ['S', 'M', 'L']);
    assert.deepEqual(result.body.products[0].variants, []);
    assert.ok(calls.includes('/rest/v1/product_variants'));
    assert.ok(calls.includes('/rest/v1/orders'));
  } finally {
    global.fetch = originalFetch;
  }
});
