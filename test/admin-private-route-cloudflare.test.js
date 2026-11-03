const { test } = require('node:test');
const assert = require('node:assert/strict');
const workerPromise = import('../cloudflare/worker.mjs');

test('private admin paths missing from public assets are forwarded to the backend', async () => {
  const worker = await workerPromise;
  const originalFetch = global.fetch;
  let forwarded = null;
  global.fetch = async request => {
    forwarded = new Request(request);
    return new Response('<html>Shop More Admin</html>', { status: 200, headers: { 'Content-Type': 'text/html' } });
  };
  try {
    const response = await worker.default.fetch(
      new Request('https://shopmore.example/private-admin-entry-123456'),
      { API_ORIGIN: 'https://shopmore-production-a2df.up.railway.app', ASSETS: { fetch: async () => new Response('Not found', { status: 404 }) } }
    );
    assert.equal(response.status, 200);
    assert.match(await response.text(), /Shop More Admin/);
    assert.equal(new URL(forwarded.url).pathname, '/private-admin-entry-123456');
    assert.equal(new URL(forwarded.url).origin, 'https://shopmore-production-a2df.up.railway.app');
  } finally {
    global.fetch = originalFetch;
  }
});

test('public assets continue to be served by Cloudflare without backend forwarding', async () => {
  const worker = await workerPromise;
  const originalFetch = global.fetch;
  let backendCalled = false;
  global.fetch = async () => { backendCalled = true; throw new Error('backend should not be called'); };
  try {
    const response = await worker.default.fetch(
      new Request('https://shopmore.example/'),
      { API_ORIGIN: 'https://shopmore-production-a2df.up.railway.app', ASSETS: { fetch: async () => new Response('Storefront', { status: 200 }) } }
    );
    assert.equal(await response.text(), 'Storefront');
    assert.equal(backendCalled, false);
  } finally {
    global.fetch = originalFetch;
  }
});

test('public predictable admin aliases remain blocked', async () => {
  const worker = await workerPromise;
  const response = await worker.default.fetch(new Request('https://shopmore.example/admin.html'), {});
  assert.equal(response.status, 404);
});
