const test = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');

const routePath = require.resolve('../api/cron/release-expired');
const originalLoad = Module._load;
let cleanupCalls = 0;
let cleanupResult = { released: 2, scanned: 3 };
let cleanupError = null;

Module._load = function (request, parent, isMain) {
  if (parent && parent.filename === routePath && request === '../_supabase') {
    return {
      json(res, status, payload) {
        res.statusCode = status;
        res.payload = payload;
        return payload;
      },
      async supa() {
        return {
          ok: true,
          async json() {
            return { expired_suppliers: 0, products_unpublished: 0, expired_seller_ids: [] };
          }
        };
      }
    };
  }
  if (parent && parent.filename === routePath && request === '../_push') {
    return { async notifyUsers() {} };
  }
  if (parent && parent.filename === routePath && request === '../_cleanup') {
    return {
      async cleanupExpiredOrders() {
        cleanupCalls += 1;
        if (cleanupError) throw cleanupError;
        return cleanupResult;
      }
    };
  }
  return originalLoad.call(this, request, parent, isMain);
};

const handler = require(routePath);
Module._load = originalLoad;

async function call(method, authorization) {
  const req = { method, headers: authorization ? { authorization } : {} };
  const res = {
    status(code) { this.statusCode = code; return this; },
    json(payload) { this.payload = payload; return payload; }
  };
  await handler(req, res);
  return res;
}

test('scheduled expiry fails closed when CRON_SECRET is not configured', async () => {
  const previous = process.env.CRON_SECRET;
  delete process.env.CRON_SECRET;
  cleanupCalls = 0;
  const result = await call('POST');
  if (previous !== undefined) process.env.CRON_SECRET = previous;
  assert.equal(result.statusCode, 503);
  assert.equal(cleanupCalls, 0);
});

test('scheduled expiry rejects a missing or incorrect bearer secret', async () => {
  const previous = process.env.CRON_SECRET;
  process.env.CRON_SECRET = 'expected-secret';
  cleanupCalls = 0;
  const missing = await call('POST');
  const incorrect = await call('POST', 'Bearer wrong-secret');
  if (previous !== undefined) process.env.CRON_SECRET = previous;
  else delete process.env.CRON_SECRET;
  assert.equal(missing.statusCode, 401);
  assert.equal(incorrect.statusCode, 401);
  assert.equal(cleanupCalls, 0);
});

test('scheduled expiry delegates to the shared expiry policy and reports its result', async () => {
  const previous = process.env.CRON_SECRET;
  process.env.CRON_SECRET = 'expected-secret';
  cleanupCalls = 0;
  cleanupError = null;
  cleanupResult = { released: 2, scanned: 3 };
  const result = await call('POST', 'Bearer expected-secret');
  if (previous !== undefined) process.env.CRON_SECRET = previous;
  else delete process.env.CRON_SECRET;
  assert.equal(result.statusCode, 200);
  assert.deepEqual(result.payload, {
    ok: true,
    released: 2,
    scanned: 3,
    supplier_trials: { expired_suppliers: 0, products_unpublished: 0 }
  });
  assert.equal(cleanupCalls, 1);
});

test('scheduled expiry reports shared cleanup failures without exposing success', async () => {
  const previous = process.env.CRON_SECRET;
  process.env.CRON_SECRET = 'expected-secret';
  cleanupError = new Error('Could not load expired orders');
  const result = await call('POST', 'Bearer expected-secret');
  cleanupError = null;
  if (previous !== undefined) process.env.CRON_SECRET = previous;
  else delete process.env.CRON_SECRET;
  assert.equal(result.statusCode, 500);
  assert.match(result.payload.error, /expired orders/i);
});
