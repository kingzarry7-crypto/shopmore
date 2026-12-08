const test = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');

const helperPath = require.resolve('../api/_order-notifications');
const originalLoad = Module._load;
let savedRows;
let pushUsers;
let pushPayload;
let inboxOk = true;
const originalResendKey = process.env.RESEND_API_KEY;
const originalEmailFrom = process.env.EMAIL_FROM;
delete process.env.RESEND_API_KEY;
delete process.env.EMAIL_FROM;

Module._load = function (request, parent, isMain) {
  if (request === './_supabase' && parent && parent.filename === helperPath) {
    return {
      async supa(path, options) {
        if (path.startsWith('/rest/v1/order_items?')) { return { ok: true, async json() { return [{ title: 'Sample product', quantity: 1, price: 4150 }]; } }; }
        if (path === '/rest/v1/messages') {
          savedRows = JSON.parse(options.body);
          return { ok: inboxOk, async text() { return 'inbox unavailable'; } };
        }
        if (path.startsWith('/rest/v1/orders?id=eq.')) {
          return { ok: true, async json() { return [{ id: '22222222-2222-4222-8222-222222222222', email: 'customer@example.com', user_id: '33333333-3333-4333-8333-333333333333', tracking_code: 'SM-2026-ABC1234567', first_name: 'Test', total: 6150, shipping: 2000, address: '12 Market Road', city: 'Ikeja', state: 'Lagos', delivery_method: 'Standard delivery', estimated_delivery: 'Within 72 hours (Nigeria delivery)' }]; } };
        }
        if (path.startsWith('/rest/v1/profiles?id=eq.')) {
          return { ok: true, async json() { return [{ preferences: { orderUpdates: true } }]; } };
        }
        throw new Error('Unexpected notification query: ' + path);
      }
    };
  }
  if (request === './_push' && parent && parent.filename === helperPath) {
    return {
      async notifyUsers(ids, payload) {
        pushUsers = ids;
        pushPayload = payload;
        return { sent: 1, configured: true };
      }
    };
  }
  return originalLoad.call(this, request, parent, isMain);
};

const { notifyOrderUpdate, notifyOrderPayment } = require(helperPath);
Module._load = originalLoad;

test('order updates are saved to the customer inbox and sent to subscribed devices', async () => {
  savedRows = null;
  pushUsers = null;
  pushPayload = null;
  inboxOk = true;
  const result = await notifyOrderUpdate({
    userId: '33333333-3333-4333-8333-333333333333',
    adminId: '11111111-1111-4111-8111-111111111111',
    orderId: '22222222-2222-4222-8222-222222222222',
    title: 'Order delivery update',
    body: 'Your order has been dispatched.',
    eventKey: 'dispatched-2026-11-05'
  });
  assert.equal(savedRows.length, 1);
  assert.equal(savedRows[0].user_id, pushUsers[0]);
  assert.equal(savedRows[0].title, 'Order delivery update');
  assert.equal(pushPayload.url, '/#/account');
  assert.match(pushPayload.tag, /dispatched/);
  assert.deepEqual(result, { inbox: true, push: 1, pushConfigured: true });
});

test('a failed inbox write does not prevent a push attempt', async () => {
  inboxOk = false;
  pushUsers = null;
  const result = await notifyOrderUpdate({
    userId: '33333333-3333-4333-8333-333333333333',
    adminId: '11111111-1111-4111-8111-111111111111',
    orderId: '22222222-2222-4222-8222-222222222222',
    title: 'Order status update',
    body: 'Your order is being processed.',
    eventKey: 'processing'
  });
  assert.ok(pushUsers);
  assert.equal(result.inbox, false);
  assert.equal(result.push, 1);
});

test('paid order confirmation email includes delivery fee, address and estimate', async () => {
  const originalFetch = global.fetch;
  const oldKey = process.env.RESEND_API_KEY, oldFrom = process.env.EMAIL_FROM;
  let emailPayload;
  process.env.RESEND_API_KEY = 'test-resend-key'; process.env.EMAIL_FROM = 'ShopMore <orders@example.com>';
  global.fetch = async (url, options) => { emailPayload = JSON.parse(options.body); return { ok: true }; };
  try {
    const result = await notifyOrderPayment({ orderId: '22222222-2222-4222-8222-222222222222', event: 'success' });
    assert.equal(result.sent, true);
    assert.match(emailPayload.html, /Delivery fee/);
    assert.match(emailPayload.html, /₦2,000/);
    assert.match(emailPayload.html, /Within 72 hours/);
    assert.match(emailPayload.html, /12 Market Road, Ikeja, Lagos/);
    assert.match(emailPayload.html, /₦6,150/);
  } finally {
    global.fetch = originalFetch;
    if (oldKey === undefined) delete process.env.RESEND_API_KEY; else process.env.RESEND_API_KEY = oldKey;
    if (oldFrom === undefined) delete process.env.EMAIL_FROM; else process.env.EMAIL_FROM = oldFrom;
  }
});

test.after(() => {
  if (originalResendKey !== undefined) process.env.RESEND_API_KEY = originalResendKey;
  else delete process.env.RESEND_API_KEY;
  if (originalEmailFrom !== undefined) process.env.EMAIL_FROM = originalEmailFrom;
  else delete process.env.EMAIL_FROM;
});
