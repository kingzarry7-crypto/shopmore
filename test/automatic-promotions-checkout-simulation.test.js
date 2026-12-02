const test = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');

const routePath = require.resolve('../api/orders');
const originalLoad = Module._load;
const userId = '11111111-1111-4111-8111-111111111111';
const orderId = '33333333-3333-4333-8333-333333333333';
let calls = [];
let transactionResponse;

const mockSupa = async (path, options = {}) => {
  calls.push({ path, options });
  if (path.startsWith('/rest/v1/products?id=in.(')) {
    return { ok: true, async json() { return [{ id: 'p1', title: 'Dress', category: 'Fashion', price: 10000, stock: 10, seller_id: null }]; } };
  }
  if (path.startsWith('/rest/v1/product_variants?')) return { ok: true, async json() { return []; } };
  if (path === '/rest/v1/rpc/create_shopmore_order') {
    if (!transactionResponse.ok) return transactionResponse;
    return {
      ok: true,
      async json() { return transactionResponse.data; }
    };
  }
  if (path.startsWith('/rest/v1/abandoned_carts?')) return { ok: true };
  throw new Error('Unexpected isolated Supabase request: ' + path);
};

Module._load = function (request, parent, isMain) {
  if (parent && parent.filename === routePath) {
    if (request === './_supabase') return {
      json(res, status, payload) { res.statusCode = status; res.payload = payload; return payload; },
      async requireUser() { return { user: { id: userId } }; },
      supa: mockSupa,
      adminEmails() { return []; }
    };
    if (request === './_cleanup') return { async cleanupExpiredOrders() {} };
    if (request === './_push') return { async notifyUsers() {} };
    if (request === './_store-settings') return {
      async loadStoreSettings() {
        return { shipping_fee: 1500, free_shipping_from: 75000, delivery_areas: [], opay_account_name: 'ShopMore', opay_account_number: '1234567890' };
      },
      isDeliveryAreaSupported() { return true; },
      resolveDeliveryFee(city, state, settings) { return Number(settings.shipping_fee || 0); },
      isPaymentMethodConfigured() { return true; }
    };
  }
  return originalLoad.call(this, request, parent, isMain);
};
const handler = require(routePath);
Module._load = originalLoad;

function reset(data, ok = true) {
  calls = [];
  transactionResponse = {
    ok,
    data: data || {
      order: {
        id: orderId, subtotal: 20000, shipping: 1500, total: 19500,
        status: 'pending', payment_status: 'pending',
        promotion_discount_amount: 2000, promotion_name: 'Fashion 10%'
      },
      items: [{ product_id: 'p1', title: 'Dress', category: 'Fashion', price: 10000, quantity: 2 }]
    },
    async text() { return JSON.stringify({ message: 'Atomic order transaction failed' }); }
  };
}
async function checkout(overrides = {}) {
  const req = {
    method: 'POST',
    body: {
      items: [{ id: 'p1', qty: 2 }],
      customer: { firstName: 'Test', lastName: 'Buyer', phone: '08000000000', email: 'buyer@example.test', address: '1 Test Road', city: 'Lagos', state: 'Lagos' },
      paymentMethod: 'opay',
      paymentProvider: 'opay',
      ...overrides
    }
  };
  const res = { status(code) { this.statusCode = code; return this; }, json(payload) { this.payload = payload; return payload; } };
  await handler(req, res);
  return res;
}

test('isolated checkout submits product identifiers and quantities to one atomic database transaction', async () => {
  reset();
  const res = await checkout({ promotionDiscountAmount: 999999 });
  assert.equal(res.statusCode, 201);
  assert.equal(res.payload.order.promotion_discount_amount, 2000);
  assert.equal(res.payload.order.total, 19500);
  const rpc = calls.find(call => call.path === '/rest/v1/rpc/create_shopmore_order');
  assert.ok(rpc, 'atomic order RPC should be called');
  const args = JSON.parse(rpc.options.body);
  assert.equal(args.p_user_id, userId);
  assert.deepEqual(args.p_items, [{ product_id: 'p1', variant_id: null, quantity: 2, size: '', color: '' }]);
  assert.equal(args.p_coupon_code, null);
  assert.equal(Object.hasOwn(args.p_items[0], 'price'), false);
  assert.equal(calls.filter(call => call.path === '/rest/v1/rpc/create_shopmore_order').length, 1);
  assert.equal(calls.some(call => call.path === '/rest/v1/order_items'), false);
  assert.equal(calls.some(call => call.path === '/rest/v1/rpc/reserve_order_stock'), false);
  assert.equal(calls.some(call => call.path === '/rest/v1/rpc/apply_automatic_promotion'), false);
});

test('atomic transaction response is returned with database-calculated promotion totals', async () => {
  reset({
    order: { id: orderId, subtotal: 20000, shipping: 1500, total: 21500, promotion_discount_amount: 0 },
    items: [{ product_id: 'p1', title: 'Dress', price: 10000, quantity: 2 }]
  });
  const res = await checkout();
  assert.equal(res.statusCode, 201);
  assert.equal(res.payload.order.total, 21500);
  assert.equal(res.payload.order.promotion_discount_amount, 0);
});

test('coupon is passed into the same transaction and is never stacked with automatic promotion', async () => {
  reset({
    order: { id: orderId, subtotal: 20000, shipping: 1500, total: 19500, coupon_code: 'SAVE10', discount_amount: 2000, promotion_discount_amount: 0 },
    items: []
  });
  const res = await checkout({ couponCode: 'SAVE10' });
  assert.equal(res.statusCode, 201);
  const args = JSON.parse(calls.find(call => call.path === '/rest/v1/rpc/create_shopmore_order').options.body);
  assert.equal(args.p_coupon_code, 'SAVE10');
  assert.equal(calls.some(call => call.path === '/rest/v1/rpc/apply_automatic_promotion'), false);
  assert.equal(calls.some(call => call.path === '/rest/v1/rpc/apply_discount_code'), false);
});

test('transaction failure returns an error without issuing compensating partial-order deletes', async () => {
  reset(null, false);
  const res = await checkout();
  assert.equal(res.statusCode, 400);
  assert.match(res.payload.error, /Atomic order transaction failed/);
  assert.equal(calls.filter(call => call.path === '/rest/v1/rpc/create_shopmore_order').length, 1);
  assert.equal(calls.some(call => call.path.startsWith('/rest/v1/orders?id=') && call.options.method === 'DELETE'), false);
  assert.equal(calls.some(call => call.path === '/rest/v1/order_items'), false);
});
