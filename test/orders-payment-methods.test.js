const test = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');

const routePath = require.resolve('../api/orders');
const originalLoad = Module._load;

let settings;
let orderCreated;
let orderNumber = 1;

Module._load = function (request, parent, isMain) {
  if (request === './_supabase' && parent && parent.filename === routePath) {
    return {
      json(res, status, payload) { res.statusCode = status; res.payload = payload; return payload; },
      async requireUser() { return { user: { id: '11111111-1111-4111-8111-111111111111' } }; },
      adminEmails() { return []; },
      async supa(url, options = {}) {
        if (url.startsWith('/rest/v1/products?id=in.(')) {
          return { ok: true, async json() { return [{ id: 'product-1', title: 'Test product', category: 'General', price: 12000, stock: 5, seller_id: null }]; } };
        }
        if (url.startsWith('/rest/v1/product_variants?')) return { ok: true, async json() { return []; } };
        if (url.startsWith('/rest/v1/store_settings')) {
          return { ok: true, async json() { return [settings]; } };
        }
        if (url === '/rest/v1/rpc/create_shopmore_order') {
          orderCreated = true;
          const args = JSON.parse(options.body);
          return {
            ok: true,
            async json() {
              return {
                order: {
                  id: 'order-' + orderNumber++,
                  total: 13500,
                  payment_provider: args.p_order.payment_provider,
                  payment_expires_at: args.p_order.payment_expires_at
                },
                items: []
              };
            }
          };
        }
        return { ok: true, async json() { return []; }, async text() { return ''; } };
      }
    };
  }
  if (request === './_cleanup' && parent && parent.filename === routePath) {
    return { async cleanupExpiredOrders() { return { scanned: 0 }; } };
  }
  return originalLoad.call(this, request, parent, isMain);
};

delete require.cache[routePath];
const handler = require(routePath);
Module._load = originalLoad;

async function place(provider, configured, method = 'opay') {
  settings = {
    shipping_fee: 1500,
    free_shipping_from: 75000,
    opay_account_name: configured === 'opay' ? 'Shop More' : '',
    opay_account_number: configured === 'opay' ? '0123456789' : '',
    palmpay_account_name: configured === 'palmpay' ? 'Shop More' : '',
    palmpay_account_number: configured === 'palmpay' ? '9876543210' : ''
  };
  orderCreated = false;
  const req = {
    method: 'POST',
    body: {
      items: [{ id: 'product-1', qty: 1 }],
      customer: {
        firstName: 'Test', lastName: 'Customer', phone: '08000000000',
        email: 'customer@example.com', address: '1 Main Street', city: 'Lagos', state: 'Lagos'
      },
      paymentMethod: method,
      paymentProvider: provider
    }
  };
  const res = {
    status(code) { this.statusCode = code; return this; },
    json(payload) { this.payload = payload; return payload; }
  };
  await handler(req, res);
  return { ...res, orderCreated };
}

test('unconfigured OPay transfer is rejected before creating an order', async () => {
  const result = await place('opay', '');
  assert.equal(result.statusCode, 400);
  assert.match(result.payload.error, /OPay.*not configured/i);
  assert.equal(result.orderCreated, false);
});

test('unconfigured PalmPay transfer is rejected before creating an order', async () => {
  const result = await place('palmpay', '');
  assert.equal(result.statusCode, 400);
  assert.match(result.payload.error, /PalmPay.*not configured/i);
  assert.equal(result.orderCreated, false);
});

test('configured OPay transfer continues through the existing order creation path', async () => {
  const result = await place('opay', 'opay');
  assert.equal(result.statusCode, 201);
  assert.equal(result.orderCreated, true);
});


test('configured PalmPay transfer continues through the existing order creation path', async () => {
  const result = await place('palmpay', 'palmpay');
  assert.equal(result.statusCode, 201);
  assert.equal(result.orderCreated, true);
});

test('Cash on Delivery is rejected before creating an order', async () => {
  const result = await place('opay', '', 'cod');
  assert.equal(result.statusCode, 400);
  assert.match(result.payload.error, /not configured|unsupported payment method/i);
  assert.equal(result.orderCreated, false);
});

test('Flutterwave card payment is accepted without requiring a manual-transfer account', async () => {
  const result = await place('flutterwave', '', 'flutterwave');
  assert.equal(result.statusCode, 201);
  assert.equal(result.orderCreated, true);
});


test('database schema baseline supports Flutterwave customer card orders', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const schema = fs.readFileSync(path.join(__dirname, '..', 'supabase', 'schema.sql'), 'utf8');
  assert.match(schema, /payment_method text not null check \(payment_method in \('opay','cod','flutterwave'\)\)/);
  assert.match(schema, /payment_provider text check \(payment_provider is null or payment_provider in \('opay','palmpay','flutterwave'\)\)/);
  assert.match(schema, /flutterwave_tx_ref text/);
});
