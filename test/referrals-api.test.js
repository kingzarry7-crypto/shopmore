const test = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');

const routePath = require.resolve('../api/referrals');
const originalLoad = Module._load;
let requests = [];
Module._load = function (request, parent, isMain) {
  if (request === './_supabase' && parent && parent.filename === routePath) {
    return {
      json(res, status, payload) { res.statusCode = status; res.payload = payload; return payload; },
      async requireUser() { return { user: { id: '11111111-1111-4111-8111-111111111111' } }; },
      async supa(path) {
        requests.push(path);
        if (path.includes('/rest/v1/profiles?')) return { ok: true, async json() { return [{ referral_code: 'SMABC12345' }]; } };
        if (path.includes('/rest/v1/customer_referrals?')) return { ok: true, async json() { return [
          { status: 'pending', reward_coupon_id: null, reward_coupon_code: null, qualified_at: null, created_at: '2026-12-01T09:00:00Z' },
          { status: 'rewarded', reward_coupon_id: '22222222-2222-4222-8222-222222222222', reward_coupon_code: 'FRIEND12345678', qualified_at: '2026-12-01T10:00:00Z', created_at: '2026-12-01T08:00:00Z' }
        ]; } }
        if (path.includes('/rest/v1/discount_codes?')) return { ok: true, async json() { return [{ id: '22222222-2222-4222-8222-222222222222', active: true, ends_at: '2027-01-01T00:00:00Z' }]; } }
        if (path.includes('/rest/v1/discount_redemptions?')) return { ok: true, async json() { return []; } }
        throw new Error('Unexpected request ' + path);
      }
    };
  }
  return originalLoad.call(this, request, parent, isMain);
};
const handler = require(routePath);
Module._load = originalLoad;

test('referral endpoint returns personal link, pending progress and earned rewards', async () => {
  requests = [];
  const req = { method: 'GET', headers: {} };
  const res = { status(code) { this.statusCode = code; return this; }, json(payload) { this.payload = payload; return payload; } };
  await handler(req, res);
  assert.equal(res.statusCode, 200);
  assert.equal(res.payload.referralCode, 'SMABC12345');
  assert.equal(res.payload.referralUrl, 'https://shopmore.best/?ref=SMABC12345');
  assert.equal(res.payload.pendingCount, 1);
  assert.equal(res.payload.earnedCount, 1);
  assert.equal(res.payload.referrals[0].status, 'pending_verification');
  assert.equal(res.payload.rewards[0].code, 'FRIEND12345678');
  assert.ok(requests.some(path => path.includes('referrer_id=eq.11111111-1111-4111-8111-111111111111')));
  assert.ok(requests.some(path => path.includes('/rest/v1/discount_redemptions?')));
});

test('referral endpoint rejects non-GET methods', async () => {
  const req = { method: 'POST', headers: {} };
  const res = { status(code) { this.statusCode = code; return this; }, json(payload) { this.payload = payload; return payload; } };
  await handler(req, res);
  assert.equal(res.statusCode, 405);
});
