const test = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');

const routePath = require.resolve('../api/orders');
const originalLoad = Module._load;
const userId = '11111111-1111-4111-8111-111111111111';
const orderId = '33333333-3333-4333-8333-333333333333';
let calls;
let rpcResult;
let rpcFailure;
let couponUsed;

const mockSupa = async (path, options = {}) => {
  calls.push({ path, options });
  if (path.startsWith('/rest/v1/products?')) {
    return { ok: true, async json() { return [{ id: 'p1', title: 'Dress', category: 'Fashion', price: 10000, stock: 5 }]; } };
  }
  if (path.startsWith('/rest/v1/product_variants?')) {
    return { ok: true, async json() { return []; } };
  }
  if (path === '/rest/v1/store_settings?id=eq.1&select=*') {
    return { ok: true, async json() { return [{ opay_account_name: 'ShopMore', opay_account_number: '1234567890', shipping_fee: 1500, free_shipping_from: 75000 }]; } };
  }
  if (path === '/rest/v1/orders' && options.method === 'POST') {
    return { ok: true, async json() { return [{ id: orderId, subtotal: 20000, shipping: 1500, total: 21500, status: 'pending', payment_status: 'pending' }]; } };
  }
  if (path === '/rest/v1/rpc/apply_automatic_promotion') {
    if (rpcFailure) return { ok: false, status: 500, async text() { return 'isolated promotion simulation failure'; } };
    return { ok: true, async json() { return rpcResult; } };
  }
  if (path === '/rest/v1/rpc/apply_discount_code') {
    couponUsed = true;
    return { ok: true, async json() { return { coupon_code: 'SAVE10', discount_amount: 2000, total: 19500 }; } };
  }
  if (path === '/rest/v1/order_items' || path === '/rest/v1/rpc/reserve_order_stock' || path.startsWith('/rest/v1/abandoned_carts?')) {
    return { ok: true, async json() { return []; } };
  }
  if (path.startsWith('/rest/v1/orders?id=') && options.method === 'DELETE') {
    return { ok: true, async json() { return []; } };
  }
  throw new Error('Unexpected isolated Supabase request: ' + path);
};

Module._load = function (request, parent, isMain) {
  if (parent && parent.filename === routePath) {
    if (request === './_supabase') return {
      json(res, status, payload) { res.statusCode = status; res.payload = payload; return payload; },
      async requireUser() { return { user: { id: userId } }; },
      supa: mockSupa
    };
    if (request === './_cleanup') return { async cleanupExpiredOrders() {} };
    if (request === './_store-settings') return {
      async loadStoreSettings() { return { shipping_fee: 1500, free_shipping_from: 75000, delivery_areas: [], opay_account_name: 'ShopMore', opay_account_number: '1234567890' }; },
      isDeliveryAreaSupported() { return true; },
      resolveDeliveryFee(city, state, settings) { return Number(settings.shipping_fee || 0); },
      isPaymentMethodConfigured() { return true; }
    };
  }
  return originalLoad.call(this, request, parent, isMain);
};
const handler = require(routePath);
Module._load = originalLoad;

function reset() {
  calls = [];
  rpcResult = { promotion_applied: true, promotion_id: '22222222-2222-4222-8222-222222222222', promotion_name: 'Fashion 10%', discount_amount: 2000, total: 19500 };
  rpcFailure = false;
  couponUsed = false;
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

test('isolated checkout simulation applies the RPC result and sends server-priced category/product lines', async () => {
  reset();
  const res = await checkout({ promotionDiscountAmount: 999999 });
  assert.equal(res.statusCode, 201);
  assert.equal(res.payload.order.promotion_discount_amount, 2000);
  assert.equal(res.payload.order.total, 19500);
  const rpc = calls.find(call => call.path === '/rest/v1/rpc/apply_automatic_promotion');
  assert.ok(rpc, 'automatic promotion RPC should be called');
  const args = JSON.parse(rpc.options.body);
  assert.equal(args.p_subtotal, 20000);
  assert.deepEqual(args.p_cart_items, [{ product_id: 'p1', category: 'Fashion', line_total: 20000 }]);
  assert.equal(Object.hasOwn(args, 'promotionDiscountAmount'), false);
});

test('isolated checkout simulation leaves totals unchanged when no campaign is eligible', async () => {
  reset();
  rpcResult = { promotion_applied: false, discount_amount: 0, total: 21500 };
  const res = await checkout();
  assert.equal(res.statusCode, 201);
  assert.equal(res.payload.order.promotion_discount_amount, undefined);
  assert.equal(res.payload.order.total, 21500);
});

test('coupon checkout skips automatic promotion RPC so discounts cannot stack', async () => {
  reset();
  const res = await checkout({ couponCode: 'SAVE10' });
  assert.equal(res.statusCode, 201);
  assert.equal(couponUsed, true);
  assert.equal(calls.some(call => call.path === '/rest/v1/rpc/apply_automatic_promotion'), false);
  assert.equal(res.payload.order.discount_amount, 2000);
});

test('promotion RPC failure leaves the valid order undiscounted and continues checkout', async () => {
  reset();
  rpcFailure = true;
  const res = await checkout();
  assert.equal(res.statusCode, 201);
  assert.equal(res.payload.order.total, 21500);
  assert.equal(res.payload.order.promotion_discount_amount, undefined);
  assert.equal(calls.some(call => call.path.startsWith('/rest/v1/orders?id=') && call.options.method === 'DELETE'), false);
  assert.equal(calls.some(call => call.path === '/rest/v1/order_items'), true);
});

test('database function gates active dates, global and per-user limits, and all/category/product scopes', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const sql = fs.readFileSync(path.join(__dirname, '..', 'supabase/migrations/20261103210000_automatic_promotions.sql'), 'utf8');
  assert.match(sql, /active\s*=\s*true[\s\S]*starts_at\s+is\s+null\s+or\s+starts_at\s*<=\s*now\(\)/i);
  assert.match(sql, /ends_at\s+is\s+null\s+or\s+ends_at\s*>\s*now\(\)/i);
  assert.match(sql, /v_uses\s*>=\s*v_promotion\.max_redemptions/i);
  assert.match(sql, /v_user_uses\s*>=\s*v_promotion\.per_user_limit/i);
  assert.match(sql, /v_promotion\.scope\s*=\s*'all'/i);
  assert.match(sql, /v_promotion\.scope\s*=\s*'category'[\s\S]*v_item->>'category'/i);
  assert.match(sql, /v_promotion\.scope\s*=\s*'products'[\s\S]*v_item->>'product_id'/i);
  assert.match(sql, /minimum_subtotal\s*<=\s*p_subtotal/i);
});
