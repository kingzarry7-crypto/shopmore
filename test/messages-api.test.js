const test = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');

const routePath = require.resolve('../api/messages');
const originalLoad = Module._load;
let calls = [];
let rows = [{ id: 'message-1', title: 'Order update' }];

Module._load = function (request, parent, isMain) {
  if (request === './_supabase' && parent && parent.filename === routePath) {
    return {
      json(res, status, payload) { res.statusCode = status; res.payload = payload; return payload; },
      async requireUser() { return { user: { id: 'customer-123' } }; },
      async supa(path, options) {
        calls.push({ path, options: options || {} });
        return { ok: true, async json() { return rows; } };
      }
    };
  }
  return originalLoad.call(this, request, parent, isMain);
};
const handler = require(routePath);
Module._load = originalLoad;

async function call(method, body) {
  const req = { method, body: body || {} };
  const res = {};
  await handler(req, res);
  return res;
}

test('customer inbox GET returns only the authenticated account message fields', async () => {
  calls = [];
  const res = await call('GET');
  assert.equal(res.statusCode, 200);
  assert.deepEqual(res.payload.messages, rows);
  assert.match(calls[0].path, /user_id=eq\.customer-123/);
  assert.match(calls[0].path, /category,read_at,created_at/);
});

test('customer can mark only their own inbox message read or unread', async () => {
  calls = [];
  const read = await call('PATCH', { id: 'message-1' });
  assert.equal(read.statusCode, 200);
  assert.match(calls[0].path, /id=eq\.message-1&user_id=eq\.customer-123/);
  assert.ok(calls[0].options.body.includes('"read_at":"'));

  calls = [];
  const unread = await call('PATCH', { id: 'message-1', read: false });
  assert.equal(unread.statusCode, 200);
  assert.equal(calls[0].options.body, '{"read_at":null}');
});

test('customer can mark all their unread messages read without touching other accounts', async () => {
  calls = [];
  const res = await call('PATCH', { all: true });
  assert.equal(res.statusCode, 200);
  assert.match(calls[0].path, /user_id=eq\.customer-123/);
  assert.match(calls[0].path, /read_at=is\.null/);
  assert.equal(calls[0].options.body.includes('"read_at":"'), true);
});

test('customer can delete only their own inbox message', async () => {
  calls = [];
  const res = await call('DELETE', { id: 'message-1' });
  assert.equal(res.statusCode, 200);
  assert.deepEqual(res.payload, { ok: true, id: 'message-1' });
  assert.match(calls[0].path, /id=eq\.message-1&user_id=eq\.customer-123/);
  assert.equal(calls[0].options.method, 'DELETE');
});

test('inbox mutation endpoints reject missing message ids and unsupported methods', async () => {
  assert.equal((await call('PATCH', {})).statusCode, 400);
  assert.equal((await call('DELETE', {})).statusCode, 400);
  assert.equal((await call('PUT', {})).statusCode, 405);
});
