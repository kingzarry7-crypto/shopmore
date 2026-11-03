const test = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');

const routePath = require.resolve('../api/admin/broadcast');
const originalLoad = Module._load;
let recipientQuery = '';
let recipientReads = 0;
let broadcastCalls = 0;
const admin = { user: { id: '11111111-1111-4111-8111-111111111111', email: 'owner@example.com' } };

Module._load = function (request, parent, isMain) {
  if (request === '../_supabase' && parent && parent.filename === routePath) {
    return {
      json(res, status, payload) { res.statusCode = status; res.payload = payload; return payload; },
      async requireAdmin() { return admin; },
      async supa(path) {
        if (path.startsWith('/rest/v1/profiles?')) {
          recipientReads += 1;
          recipientQuery = path;
          return { ok: true, async json() { return [{ email: 'opted-in@example.com' }]; } };
        }
        if (path === '/rest/v1/broadcasts') {
          broadcastCalls += 1;
          return { ok: true };
        }
        throw new Error('Unexpected Supabase path: ' + path);
      }
    };
  }
  return originalLoad.call(this, request, parent, isMain);
};
const handler = require(routePath);
Module._load = originalLoad;

async function call(body) {
  recipientQuery = ''; recipientReads = 0; broadcastCalls = 0;
  const originalFetch = global.fetch;
  let emailRequests = 0;
  global.fetch = async () => {
    emailRequests += 1;
    return { ok: true, async text() { return ''; } };
  };
  const req = { method: 'POST', body };
  const res = { status(code) { this.statusCode = code; return this; }, json(payload) { this.payload = payload; return payload; } };
  try { await handler(req, res); }
  finally { global.fetch = originalFetch; }
  return { statusCode: res.statusCode, payload: res.payload, recipientQuery, recipientReads, broadcastCalls, emailRequests };
}

test('marketing broadcasts reject an all-customer audience before reading recipients or sending email', async () => {
  process.env.RESEND_API_KEY = 'test-key';
  process.env.EMAIL_FROM = 'Shop More <shop@example.com>';
  const result = await call({ audience: 'all', subject: 'Sale', message: 'A promotion' });
  assert.equal(result.statusCode, 400);
  assert.equal(result.recipientReads, 0);
  assert.equal(result.emailRequests, 0);
  assert.equal(result.broadcastCalls, 0);
});

test('marketing broadcasts target only customers with recorded marketing opt-in', async () => {
  process.env.RESEND_API_KEY = 'test-key';
  process.env.EMAIL_FROM = 'Shop More <shop@example.com>';
  const result = await call({ audience: 'subscribers', subject: 'Sale', message: 'A promotion' });
  assert.equal(result.statusCode, 200);
  assert.match(result.recipientQuery, /marketing_opt_in=eq\.true/);
  assert.equal(result.emailRequests, 1);
  assert.equal(result.payload.sent, 1);
});

test('email broadcast readiness endpoint reports missing provider configuration without exposing secrets', async () => {
  const oldKey = process.env.RESEND_API_KEY, oldFrom = process.env.EMAIL_FROM;
  delete process.env.RESEND_API_KEY; delete process.env.EMAIL_FROM;
  const req = { method: 'GET' };
  const res = { status(code) { this.statusCode = code; return this; }, json(payload) { this.payload = payload; return payload; } };
  try {
    await handler(req, res);
    assert.equal(res.statusCode, 200);
    assert.equal(res.payload.configured, false);
    assert.equal(res.payload.providerConfigured, false);
    assert.equal(res.payload.senderConfigured, false);
    assert.doesNotMatch(JSON.stringify(res.payload), /test-key|Bearer|secret/i);
  } finally {
    if (oldKey === undefined) delete process.env.RESEND_API_KEY; else process.env.RESEND_API_KEY = oldKey;
    if (oldFrom === undefined) delete process.env.EMAIL_FROM; else process.env.EMAIL_FROM = oldFrom;
  }
});
