const test = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');

const routePath = require.resolve('../api/admin/coupons');
const originalLoad = Module._load;
let calls = [];
let stored = null;
let announcementCalls = [];
Module._load = function (request, parent, isMain) {
  if (request === '../_promotion-notifications' && parent && parent.filename === routePath) {
    return { async notifyAllCustomers(payload) { announcementCalls.push(payload); return { notified: 2, pushSent: 1, pushConfigured: true }; } };
  }
  if (request === '../_supabase' && parent && parent.filename === routePath) {
    return {
      json(res, status, payload) { res.statusCode = status; res.payload = payload; return payload; },
      async requireAdmin() { return { user: { id: '11111111-1111-4111-8111-111111111111', email: 'kingzarry7@gmail.com' } }; },
      async supa(path, options = {}) {
        calls.push({ path, options });
        if (path === '/rest/v1/discount_codes' && options.method === 'POST') {
          stored = JSON.parse(options.body);
          return { ok: true, async json() { return [{ id: '22222222-2222-4222-8222-222222222222', ...stored }]; } };
        }
        if (path.includes('/rest/v1/discount_codes?id=') && options.method === 'PATCH') {
          return { ok: true, async json() { return [{ id: '22222222-2222-4222-8222-222222222222', ...JSON.parse(options.body) }]; } };
        }
        throw new Error('Unexpected Supabase request: ' + path);
      }
    };
  }
  return originalLoad.call(this, request, parent, isMain);
};
const handler = require(routePath);
Module._load = originalLoad;

async function call(method, body) {
  calls = [];
  announcementCalls = [];
  const req = { method, body };
  const res = { status(code) { this.statusCode = code; return this; }, json(payload) { this.payload = payload; return payload; } };
  await handler(req, res);
  return { statusCode: res.statusCode, payload: res.payload, calls };
}

test('coupon creation normalizes code and persists validated server fields as owner', async () => {
  const result = await call('POST', { code: 'welcome10', discountType: 'percentage', discountValue: 10, minimumSubtotal: 5000, maxRedemptions: 100, perUserLimit: 1, startsAt: null, endsAt: null, active: true });
  assert.equal(result.statusCode, 201);
  assert.equal(stored.code, 'WELCOME10');
  assert.equal(stored.discount_type, 'percentage');
  assert.equal(stored.discount_value, 10);
  assert.equal(stored.created_by, '11111111-1111-4111-8111-111111111111');
  assert.equal(result.payload.announcement.notified, 2);
  assert.equal(announcementCalls.length, 1);
  assert.match(announcementCalls[0].body, /WELCOME10/);
  assert.equal(announcementCalls[0].createdBy, '11111111-1111-4111-8111-111111111111');
});

test('coupon API rejects invalid percentages before any database write', async () => {
  const result = await call('POST', { code: 'TOOMUCH', discountType: 'percentage', discountValue: 150, minimumSubtotal: 0, perUserLimit: 1 });
  assert.equal(result.statusCode, 400);
  assert.match(result.payload.error, /cannot exceed 100/i);
  assert.equal(result.calls.length, 0);
});

test('coupon management cannot delete a coupon and can disable it instead', async () => {
  const result = await call('DELETE', { id: '22222222-2222-4222-8222-222222222222' });
  assert.equal(result.statusCode, 405);
  assert.equal(result.calls.length, 0);
});
