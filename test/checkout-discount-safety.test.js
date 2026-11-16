const test = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');

const routePath = require.resolve('../api/orders');
const originalLoad = Module._load;
let calls = [];
let configuredDeliveryAreas = [];
let couponResponse = { ok: true, async json() { return { coupon_code: 'SAVE10', discount_amount: 100, total: 2400 }; } };
let promotionResponse = { ok: false, async text() { return 'No automatic promotion'; } };

Module._load = function (request, parent, isMain) {
  if (parent && parent.filename === routePath && request === './_supabase') {
    return {
      json(res, status, payload) { res.statusCode = status; res.payload = payload; return payload; },
      async requireUser() { return { user: { id: '11111111-1111-4111-8111-111111111111' } }; },
      async supa(path, options = {}) {
        calls.push({ path, options });
        if (path === '/rest/v1/store_settings?id=eq.1&select=*') return { ok: true, async json() { return [{ shipping_fee: 1500, free_shipping_from: 75000, delivery_areas: configuredDeliveryAreas, opay_account_name: 'Shop More', opay_account_number: '0123456789' }]; } };
        if (path.startsWith('/rest/v1/products?')) return { ok: true, async json() { return [{ id: 'p1', title: 'Bag', price: 1000, stock: 5 }]; } };
        if (path.startsWith('/rest/v1/product_variants?')) return { ok: true, async json() { return []; } };
        if (path === '/rest/v1/orders' && options.method === 'POST') return { ok: true, async json() { return [{ id: '22222222-2222-4222-8222-222222222222', total: 2500 }]; } };
        if (path === '/rest/v1/rpc/apply_discount_code') return couponResponse;
        if (path === '/rest/v1/rpc/apply_automatic_promotion') return promotionResponse;
        if (path === '/rest/v1/order_items') return { ok: true };
        if (path === '/rest/v1/rpc/reserve_order_stock') return { ok: true };
        if (path.startsWith('/rest/v1/abandoned_carts?') && options.method === 'PATCH') return { ok: true };
        if (path.startsWith('/rest/v1/orders?id=') && options.method === 'DELETE') return { ok: true };
        throw new Error('Unexpected Supabase request: ' + path);
      }
    };
  }
  if (parent && parent.filename === routePath && request === './_cleanup') return { async cleanupExpiredOrders() {} };
  if (parent && parent.filename === routePath && request === './_catalog') return { FREE_SHIPPING_FROM: 75000, SHIPPING_FEE: 1500 };
  return originalLoad.call(this, request, parent, isMain);
};

const handler = require(routePath);
Module._load = originalLoad;

async function call(body) {
  calls = [];
  const req = { method: 'POST', body };
  const res = { status(code) { this.statusCode = code; return this; }, json(payload) { this.payload = payload; return payload; } };
  await handler(req, res);
  return { statusCode: res.statusCode, payload: res.payload, calls };
}

const orderBody = {
  items: [{ id: 'p1', qty: 1 }],
  customer: { firstName: 'Ada', lastName: 'Okafor', phone: '08000000000', email: 'ada@example.com', address: '1 Main Street', city: 'Lagos', state: 'Lagos' },
  paymentMethod: 'opay',
  paymentProvider: 'opay',
  couponCode: 'save10',
  discountAmount: 999999,
  total: 1
};

test('checkout calculates product subtotal server-side and applies only the submitted coupon code', async () => {
  couponResponse = { ok: true, async json() { return { coupon_code: 'SAVE10', discount_amount: 100, total: 2400 }; } };
  const result = await call(orderBody);
  assert.equal(result.statusCode, 201);
  const rpc = result.calls.find(call => call.path === '/rest/v1/rpc/apply_discount_code');
  assert.ok(rpc);
  const args = JSON.parse(rpc.options.body);
  assert.equal(args.p_code, 'SAVE10');
  assert.equal(args.p_subtotal, 1000);
  assert.equal(args.p_user_id, '11111111-1111-4111-8111-111111111111');
  assert.equal(Object.hasOwn(args, 'discountAmount'), false);
  assert.equal(result.payload.order.discount_amount, 100);
  assert.equal(result.payload.order.total, 2400);
});

test('invalid coupon fails checkout and deletes the pending order before items or stock are created', async () => {
  couponResponse = { ok: false, async text() { return JSON.stringify({ message: 'Coupon has expired' }); } };
  const result = await call(orderBody);
  assert.equal(result.statusCode, 400);
  assert.match(result.payload.error, /expired/i);
  assert.ok(result.calls.some(call => call.path.startsWith('/rest/v1/orders?id=') && call.options.method === 'DELETE'));
  assert.equal(result.calls.some(call => call.path === '/rest/v1/order_items'), false);
  assert.equal(result.calls.some(call => call.path === '/rest/v1/rpc/reserve_order_stock'), false);
});


test('checkout accepts any city in a Nigerian state even when legacy city restrictions exist', async () => {
  couponResponse = { ok: true, async json() { return { coupon_code: 'SAVE10', discount_amount: 100, total: 2400 }; } };
  configuredDeliveryAreas = ['Ikeja, Lagos'];
  const result = await call(Object.assign({}, orderBody, {
    customer: Object.assign({}, orderBody.customer, { city: 'Surulere', state: 'Lagos' })
  }));
  assert.equal(result.statusCode, 201);
  assert.ok(result.calls.some(call => call.path === '/rest/v1/orders' && call.options.method === 'POST'));
  assert.ok(result.calls.some(call => call.path === '/rest/v1/rpc/reserve_order_stock'));
  configuredDeliveryAreas = [];
});

test('checkout accepts a configured city and state regardless of capitalization', async () => {
  couponResponse = { ok: true, async json() { return { coupon_code: 'SAVE10', discount_amount: 100, total: 2400 }; } };
  configuredDeliveryAreas = ['Ikeja, Lagos'];
  const result = await call(Object.assign({}, orderBody, {
    customer: Object.assign({}, orderBody.customer, { city: ' ikeja ', state: 'LAGOS' })
  }));
  assert.equal(result.statusCode, 201);
  configuredDeliveryAreas = [];
});


test('checkout with a blank optional coupon skips coupon redemption and still creates the order', async () => {
  promotionResponse = { ok: false, async text() { return 'Promotion lookup unavailable'; } };
  const result = await call(Object.assign({}, orderBody, { couponCode: '' }));
  assert.equal(result.statusCode, 201);
  assert.equal(result.payload.order.total, 2500);
  assert.equal(result.calls.some(call => call.path === '/rest/v1/rpc/apply_discount_code'), false);
  assert.ok(result.calls.some(call => call.path === '/rest/v1/rpc/apply_automatic_promotion'));
  assert.ok(result.calls.some(call => call.path === '/rest/v1/order_items'));
  assert.ok(result.calls.some(call => call.path === '/rest/v1/rpc/reserve_order_stock'));
});
