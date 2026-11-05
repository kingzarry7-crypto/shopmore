const test = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');

const helperPath = require.resolve('../api/_order-notifications');
const originalLoad = Module._load;
let savedRows;
let pushUsers;
let pushPayload;
let inboxOk = true;

Module._load = function (request, parent, isMain) {
  if (request === './_supabase' && parent && parent.filename === helperPath) {
    return {
      async supa(path, options) {
        assert.equal(path, '/rest/v1/messages');
        savedRows = JSON.parse(options.body);
        return { ok: inboxOk, async text() { return 'inbox unavailable'; } };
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

const { notifyOrderUpdate } = require(helperPath);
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
