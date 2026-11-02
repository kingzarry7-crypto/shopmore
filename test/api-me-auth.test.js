const { test } = require('node:test');
const assert = require('node:assert/strict');

test('a normal customer can load /api/me without querying the private admin allowlist', async () => {
  const previous = { ...process.env };
  const originalFetch = global.fetch;
  process.env.SUPABASE_URL = 'https://example.supabase.co';
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'service-test';
  process.env.SUPABASE_ANON_KEY = 'anon-test';
  process.env.ADMIN_EMAILS = 'owner@example.com';
  delete require.cache[require.resolve('../api/_supabase')];
  delete require.cache[require.resolve('../api/me')];
  const handler = require('../api/me');
  const calls = [];
  global.fetch = async (url) => {
    calls.push(String(url));
    if (String(url).includes('/auth/v1/user')) return { ok: true, json: async () => ({ id: 'customer-id', email: 'customer@example.com' }) };
    if (String(url).includes('/rest/v1/profiles')) return { ok: true, json: async () => [{ id: 'customer-id', role: 'customer' }] };
    if (String(url).includes('/rest/v1/admin_allowlist')) return { ok: false, status: 401, text: async () => 'permission denied for table admin_allowlist' };
    if (String(url).includes('/rest/v1/messages')) return { ok: true, json: async () => [] };
    throw new Error('Unexpected request: ' + url);
  };
  const response = { statusCode: 200, payload: null, status(code) { this.statusCode = code; return this; }, json(payload) { this.payload = payload; return this; } };
  try {
    await handler({ method: 'GET', headers: { authorization: 'Bearer customer-token' } }, response);
    assert.equal(response.statusCode, 200);
    assert.equal(response.payload.isAdmin, false);
    assert.equal(calls.some(url => url.includes('/rest/v1/admin_allowlist')), false);
  } finally {
    global.fetch = originalFetch;
    for (const key of Object.keys(process.env)) if (!(key in previous)) delete process.env[key];
    Object.assign(process.env, previous);
  }
});

test('owner login reports a Supabase credential/permission failure accurately', async () => {
  const previous = { ...process.env };
  const originalFetch = global.fetch;
  process.env.SUPABASE_URL = 'https://example.supabase.co';
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'service-test';
  process.env.SUPABASE_ANON_KEY = 'anon-test';
  process.env.ADMIN_EMAILS = 'owner@example.com';
  delete require.cache[require.resolve('../api/_supabase')];
  delete require.cache[require.resolve('../api/me')];
  const handler = require('../api/me');
  global.fetch = async (url) => {
    if (String(url).includes('/auth/v1/user')) return { ok: true, json: async () => ({ id: 'owner-id', email: 'owner@example.com' }) };
    if (String(url).includes('/rest/v1/profiles')) return { ok: true, json: async () => [{ id: 'owner-id', role: 'customer' }] };
    if (String(url).includes('/rest/v1/admin_allowlist')) return { ok: false, status: 401, text: async () => 'permission denied for table admin_allowlist' };
    throw new Error('Unexpected request: ' + url);
  };
  const response = { statusCode: 200, payload: null, status(code) { this.statusCode = code; return this; }, json(payload) { this.payload = payload; return this; } };
  try {
    await handler({ method: 'GET', headers: { authorization: 'Bearer owner-token' } }, response);
    assert.equal(response.statusCode, 500);
    assert.match(response.payload.error, /SUPABASE_SERVICE_ROLE_KEY/);
    assert.doesNotMatch(response.payload.error, /migration is not installed/i);
  } finally {
    global.fetch = originalFetch;
    for (const key of Object.keys(process.env)) if (!(key in previous)) delete process.env[key];
    Object.assign(process.env, previous);
  }
});
