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

test('OPay and PalmPay customer checkout requests are rejected before creating an order', async () => {
  for (const provider of ['opay', 'palmpay']) {
    const result = await place(provider, provider);
    assert.equal(result.statusCode, 400);
    assert.match(result.payload.error, /Flutterwave is the only supported checkout payment provider/i);
    assert.equal(result.orderCreated, false);
  }
});

test('cash on delivery and any non-Flutterwave payment method are rejected', async () => {
  const result = await place('flutterwave', '', 'cod');
  assert.equal(result.statusCode, 400);
  assert.match(result.payload.error, /Flutterwave is the only supported checkout payment provider/i);
  assert.equal(result.orderCreated, false);
});

test('Flutterwave checkout is accepted without OPay or PalmPay account settings', async () => {
  const result = await place('flutterwave', '', 'flutterwave');
  assert.equal(result.statusCode, 201);
  assert.equal(result.orderCreated, true);
});

test('database schema baseline supports Flutterwave customer card orders', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const schema = fs.readFileSync(path.join(__dirname, '..', 'supabase', 'schema.sql'), 'utf8');
  assert.match(schema, /payment_method text not null default 'flutterwave' check \(payment_method = 'flutterwave'\)/);
  assert.match(schema, /payment_provider text not null default 'flutterwave' check \(payment_provider = 'flutterwave'\)/);
  assert.match(schema, /flutterwave_tx_ref text/);
  assert.match(schema, /enforce_flutterwave_only_customer_orders/);
  const migration = fs.readFileSync(path.join(__dirname, '..', 'supabase', 'migrations', '20261207100000_flutterwave_only_customer_checkout.sql'), 'utf8');
  assert.match(migration, /enforce_flutterwave_only_customer_orders/);
});

test('legacy payment-reference PATCH requests are rejected', async () => {
  const req = { method: 'PATCH', body: { id: 'order-1', paymentReference: 'MANUAL-REFERENCE' } };
  const res = {
    status(code) { this.statusCode = code; return this; },
    json(payload) { this.payload = payload; return payload; }
  };
  await handler(req, res);
  assert.equal(res.statusCode, 410);
  assert.match(res.payload.error, /Payment-reference submissions are no longer accepted/i);
});
