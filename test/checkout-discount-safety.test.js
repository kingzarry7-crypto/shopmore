const test = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');

const routePath = require.resolve('../api/orders');
const originalLoad = Module._load;
let calls = [];
let configuredDeliveryAreas = [];
let catalogProductPrice = 15000;
let minimumOrderEnabled = true;
let minimumOrderAmount = 15000;
let createResponse = {
  ok: true,
  async json() {
    return {
      order: { id: '22222222-2222-4222-8222-222222222222', total: 2400, discount_amount: 100 },
      items: [{ product_id: 'p1', title: 'Bag', price: 1000, quantity: 1 }]
    };
  }
};

Module._load = function (request, parent, isMain) {
  if (parent && parent.filename === routePath && request === './_supabase') {
    return {
      json(res, status, payload) { res.statusCode = status; res.payload = payload; return payload; },
      async requireUser() { return { user: { id: '11111111-1111-4111-8111-111111111111' } }; },
      adminEmails() { return []; },
      async supa(path, options = {}) {
        calls.push({ path, options });
        if (path === '/rest/v1/store_settings?id=eq.1&select=*') {
          return {
            ok: true,
            async json() {
              return [{
                shipping_fee: 1500,
                free_shipping_from: 75000,
                minimum_order_enabled: minimumOrderEnabled,
                minimum_order_amount: minimumOrderAmount,
                delivery_areas: configuredDeliveryAreas,
              }];
            }
          };
        }
        if (path.startsWith('/rest/v1/products?id=in.(')) return { ok: true, async json() { return [{ id: 'p1', title: 'Bag', category: 'Fashion', price: catalogProductPrice, stock: 20, seller_id: null }]; } };
        if (path.startsWith('/rest/v1/product_variants?')) return { ok: true, async json() { return []; } };
        if (path === '/rest/v1/rpc/create_shopmore_order') return createResponse;
        if (path.startsWith('/rest/v1/abandoned_carts?') && options.method === 'PATCH') return { ok: true };
        if (path.startsWith('/rest/v1/profiles?')) return { ok: true, async json() { return []; } };
        throw new Error('Unexpected Supabase request: ' + path);
      }
    };
  }
  if (parent && parent.filename === routePath && request === './_cleanup') return { async cleanupExpiredOrders() {} };
  if (parent && parent.filename === routePath && request === './_push') return { async notifyUsers() {} };
  return originalLoad.call(this, request, parent, isMain);
};

const handler = require(routePath);
Module._load = originalLoad;

async function call(body) {
  calls = [];
  const req = { method: 'POST', body };
  const res = {
    status(code) { this.statusCode = code; return this; },
    json(payload) { this.payload = payload; return payload; }
  };
  await handler(req, res);
  return { statusCode: res.statusCode, payload: res.payload, calls };
}

const orderBody = {
  items: [{ id: 'p1', qty: 1, variantId: '', size: '', color: '' }],
  customer: {
    firstName: 'Ada', lastName: 'Okafor', phone: '08000000000',
    email: 'ada@example.com', address: '1 Main Street', city: 'Lagos', state: 'Lagos'
  },
  paymentMethod: 'flutterwave',
  paymentProvider: 'flutterwave',
  couponCode: 'save10',
  discountAmount: 999999,
  total: 1
};

test('checkout sends only item identifiers and quantity to the atomic server-priced order RPC', async () => {
  createResponse = {
    ok: true,
    async json() {
      return { order: { id: '22222222-2222-4222-8222-222222222222', total: 2400, discount_amount: 100 }, items: [] };
    }
  };
  const result = await call(orderBody);
  assert.equal(result.statusCode, 201);
  const rpc = result.calls.find(call => call.path === '/rest/v1/rpc/create_shopmore_order');
  assert.ok(rpc);
  const args = JSON.parse(rpc.options.body);
  assert.equal(args.p_user_id, '11111111-1111-4111-8111-111111111111');
  assert.equal(args.p_coupon_code, 'SAVE10');
  assert.deepEqual(args.p_items, [{ product_id: 'p1', variant_id: null, quantity: 1, size: '', color: '' }]);
  assert.equal(args.p_order.currency, 'NGN');
  assert.equal(args.p_order.payment_provider, 'flutterwave');
  assert.equal(Object.hasOwn(args.p_order, 'subtotal'), false);
  assert.equal(Object.hasOwn(args.p_order, 'total'), false);
  assert.equal(Object.hasOwn(args.p_items[0], 'price'), false);
  assert.equal(result.payload.order.total, 2400);
});

test('invalid coupon rolls back the atomic RPC without follow-up delete or partial item/stock requests', async () => {
  createResponse = {
    ok: false,
    async text() { return JSON.stringify({ message: 'Coupon has expired' }); }
  };
  const result = await call(orderBody);
  assert.equal(result.statusCode, 400);
  assert.match(result.payload.error, /expired/i);
  assert.equal(result.calls.filter(call => call.path === '/rest/v1/rpc/create_shopmore_order').length, 1);
  assert.equal(result.calls.some(call => call.path === '/rest/v1/orders' && call.options.method === 'POST'), false);
  assert.equal(result.calls.some(call => call.path === '/rest/v1/order_items'), false);
  assert.equal(result.calls.some(call => call.path === '/rest/v1/rpc/reserve_order_stock'), false);
  assert.equal(result.calls.some(call => call.path.startsWith('/rest/v1/orders?id=') && call.options.method === 'DELETE'), false);
});

test('checkout accepts any city in a Nigerian state even when legacy city restrictions exist', async () => {
  createResponse = { ok: true, async json() { return { order: { id: 'order-1', total: 2500 }, items: [] }; } };
  configuredDeliveryAreas = ['Ikeja, Lagos'];
  const result = await call(Object.assign({}, orderBody, {
    customer: Object.assign({}, orderBody.customer, { city: 'Surulere', state: 'Lagos' })
  }));
  assert.equal(result.statusCode, 201);
  const args = JSON.parse(result.calls.find(call => call.path === '/rest/v1/rpc/create_shopmore_order').options.body);
  assert.equal(args.p_order.city, 'Surulere');
  configuredDeliveryAreas = [];
});

test('checkout accepts a configured city and state regardless of capitalization', async () => {
  createResponse = { ok: true, async json() { return { order: { id: 'order-2', total: 2500 }, items: [] }; } };
  configuredDeliveryAreas = ['Ikeja, Lagos'];
  const result = await call(Object.assign({}, orderBody, {
    customer: Object.assign({}, orderBody.customer, { city: ' ikeja ', state: 'LAGOS' })
  }));
  assert.equal(result.statusCode, 201);
  configuredDeliveryAreas = [];
});

test('checkout with a blank optional coupon submits null and keeps promotions inside the transaction', async () => {
  createResponse = { ok: true, async json() { return { order: { id: 'order-3', total: 2500 }, items: [] }; } };
  const result = await call(Object.assign({}, orderBody, { couponCode: '' }));
  assert.equal(result.statusCode, 201);
  const args = JSON.parse(result.calls.find(call => call.path === '/rest/v1/rpc/create_shopmore_order').options.body);
  assert.equal(args.p_coupon_code, null);
  assert.equal(result.calls.some(call => call.path === '/rest/v1/rpc/apply_discount_code'), false);
  assert.equal(result.calls.some(call => call.path === '/rest/v1/rpc/apply_automatic_promotion'), false);
});


test('checkout uses the admin-selected minimum amount instead of a hardcoded ₦15,000', async () => {
  createResponse = { ok: true, async json() { return { order: { id: 'order-custom-minimum', total: 10000 }, items: [] }; } };
  minimumOrderEnabled = true;
  minimumOrderAmount = 10000;
  catalogProductPrice = 10000;
  const result = await call(orderBody);
  assert.equal(result.statusCode, 201);
  assert.equal(result.calls.filter(call => call.path === '/rest/v1/rpc/create_shopmore_order').length, 1);
  minimumOrderEnabled = true;
  minimumOrderAmount = 15000;
  catalogProductPrice = 15000;
});

test('checkout blocks below the current admin-selected minimum and reports the correct remaining amount', async () => {
  minimumOrderEnabled = true;
  minimumOrderAmount = 10000;
  catalogProductPrice = 9000;
  const result = await call(orderBody);
  assert.equal(result.statusCode, 400);
  assert.match(result.payload.error, /at least ₦10,000/);
  assert.match(result.payload.error, /Add ₦1,000 more/);
  assert.equal(result.calls.some(call => call.path === '/rest/v1/rpc/create_shopmore_order'), false);
  minimumOrderEnabled = true;
  minimumOrderAmount = 15000;
  catalogProductPrice = 15000;
});

test('checkout does not enforce a minimum when the admin turns the requirement off', async () => {
  minimumOrderEnabled = false;
  minimumOrderAmount = 15000;
  catalogProductPrice = 500;
  createResponse = { ok: true, async json() { return { order: { id: 'order-no-minimum', total: 500 }, items: [] }; } };
  const result = await call(orderBody);
  assert.equal(result.statusCode, 201);
  assert.equal(result.calls.filter(call => call.path === '/rest/v1/rpc/create_shopmore_order').length, 1);
  minimumOrderEnabled = true;
  minimumOrderAmount = 15000;
  catalogProductPrice = 15000;
});
