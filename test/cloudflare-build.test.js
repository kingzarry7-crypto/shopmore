const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const root = path.resolve(__dirname, '..');

test('Cloudflare build contains public storefront assets but no admin files', () => {
  const dist = fs.mkdtempSync(path.join(os.tmpdir(), 'shopmore-cloudflare-build-'));
  try {
    const result = spawnSync(process.execPath, [path.join(root, 'scripts/build-cloudflare.js')], {
      cwd: root,
      encoding: 'utf8',
      env: { ...process.env, CLOUDFLARE_OUTPUT_DIR: dist }
    });
    assert.equal(result.status, 0, result.stderr || result.stdout);
    assert.equal(fs.existsSync(path.join(dist, 'index.html')), true);
    assert.equal(fs.existsSync(path.join(dist, 'seller.html')), false);
    assert.equal(fs.existsSync(path.join(dist, 'seller-messages.html')), true);
    assert.equal(fs.existsSync(path.join(dist, 'seller-settings.html')), true);
    assert.equal(fs.existsSync(path.join(dist, 'storefront-settings.js')), true);
    assert.equal(fs.existsSync(path.join(dist, 'support-chat.js')), true);
    assert.equal(fs.existsSync(path.join(dist, 'support-chat.css')), true);
    assert.equal(fs.existsSync(path.join(dist, 'shopmore-assistant-avatar.jpg')), true);
    assert.equal(fs.existsSync(path.join(dist, 'assets/shopmore-owner-logo.png')), true);
    assert.equal(fs.existsSync(path.join(dist, 'assets/premium.css')), true);
    assert.equal(fs.existsSync(path.join(dist, 'admin.html')), false);
    assert.equal(fs.existsSync(path.join(dist, '.env.example')), false);
    assert.equal(fs.existsSync(path.join(dist, 'server.js')), false);
  } finally {
    fs.rmSync(dist, { recursive: true, force: true });
  }
});

test('Cloudflare Worker proxies API calls to the configured HTTPS backend', async () => {
  const { default: worker } = await import('../cloudflare/worker.mjs');
  const originalFetch = globalThis.fetch;
  let forwarded;
  globalThis.fetch = async request => {
    forwarded = new Request(request);
    return new Response('backend response', { status: 201 });
  };

  try {
    const request = new Request('https://shop.example/api/orders?status=pending', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ total: 1200 })
    });
    const response = await worker.fetch(request, {
      API_ORIGIN: 'https://shopmore-api.example',
      ADMIN_PATH: '/owner-control-secret-2026',
      ASSETS: { fetch: async () => new Response('static') }
    });

    assert.equal(response.status, 201);
    assert.equal(await response.text(), 'backend response');
    assert.equal(forwarded.url, 'https://shopmore-api.example/api/orders?status=pending');
    assert.equal(forwarded.method, 'POST');
    assert.equal(await forwarded.text(), JSON.stringify({ total: 1200 }));
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('only the exact configured private admin path is proxied to Railway', async () => {
  const { default: worker } = await import('../cloudflare/worker.mjs');
  const originalFetch = globalThis.fetch;
  const forwarded = [];
  globalThis.fetch = async request => {
    forwarded.push(new URL(request.url).pathname);
    return new Response('private admin origin');
  };

  try {
    const env = {
      API_ORIGIN: 'https://shopmore-api.example',
      ADMIN_PATH: '/owner-control-secret-2026',
      ASSETS: { fetch: async () => new Response('public storefront') }
    };
    const privateResponse = await worker.fetch(new Request('https://shop.example/owner-control-secret-2026'), env);
    assert.equal(await privateResponse.text(), 'private admin origin');

    const publicResponse = await worker.fetch(new Request('https://shop.example/'), env);
    assert.equal(await publicResponse.text(), 'public storefront');

    const blockedAdminResponse = await worker.fetch(new Request('https://shop.example/admin.html'), env);
    assert.equal(blockedAdminResponse.status, 404);
    assert.equal(await blockedAdminResponse.text(), 'Not found');
    assert.deepEqual(forwarded, ['/owner-control-secret-2026']);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('API requests fail closed when the backend origin is missing', async () => {
  const { default: worker } = await import('../cloudflare/worker.mjs');
  const response = await worker.fetch(new Request('https://shop.example/api/me'), {
    ADMIN_PATH: '/owner-control-secret-2026',
    ASSETS: { fetch: async () => new Response('static') }
  });
  assert.equal(response.status, 503);
});

test('Cloudflare scheduled cleanup calls the protected Railway expiry endpoint', async () => {
  const { default: worker } = await import('../cloudflare/worker.mjs');
  const originalFetch = globalThis.fetch;
  let forwarded;
  globalThis.fetch = async (url, options) => {
    forwarded = { url: String(url), options };
    return Response.json({ ok: true, released: 2, scanned: 2 });
  };
  try {
    let scheduledPromise;
    worker.scheduled({}, {
      API_ORIGIN: 'https://shopmore-api.example',
      CRON_SECRET: 'test-cron-secret'
    }, { waitUntil(promise) { scheduledPromise = promise; } });
    await scheduledPromise;
    assert.equal(forwarded.url, 'https://shopmore-api.example/api/cron/release-expired');
    assert.equal(forwarded.options.method, 'POST');
    assert.equal(forwarded.options.headers.Authorization, 'Bearer test-cron-secret');
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('Cloudflare scheduled cleanup fails closed when its cron secret is missing', async () => {
  const { default: worker } = await import('../cloudflare/worker.mjs');
  let scheduledPromise;
  worker.scheduled({}, { API_ORIGIN: 'https://shopmore-api.example' }, {
    waitUntil(promise) { scheduledPromise = promise; }
  });
  await assert.rejects(scheduledPromise, /CRON_SECRET/i);
});

test('Cloudflare config schedules cleanup every five minutes and documents the shared secret requirement', () => {
  const config = fs.readFileSync(path.join(root, 'wrangler.jsonc'), 'utf8');
  const storefrontConfig = fs.readFileSync(path.join(root, 'wrangler.storefront.jsonc'), 'utf8');
  const readme = fs.readFileSync(path.join(root, 'README.md'), 'utf8');
  assert.doesNotMatch(config, /"crons"\s*:/);
  assert.match(storefrontConfig, /"crons":\s*\[\s*"\*\/5 \* \* \* \*"/);
  assert.match(storefrontConfig, /"pattern":\s*"shopmore\.best"/);
  assert.match(readme, /CRON_SECRET/);
  assert.match(readme, /same strong.*CRON_SECRET/i);
});

test('Cloudflare Worker serves the canonical root asset for SPA routes without an index.html redirect loop', async () => {
  const { default: worker } = await import('../cloudflare/worker.mjs');
  const requested = [];
  const env = {
    API_ORIGIN: 'https://shopmore-api.example',
    ASSETS: {
      fetch: async request => {
        requested.push(new URL(request.url).pathname);
        return new Response('storefront');
      }
    }
  };

  const home = await worker.fetch(new Request('https://shop.example/'), env);
  const product = await worker.fetch(new Request('https://shop.example/product/example-item'), env);

  assert.equal(home.status, 200);
  assert.equal(product.status, 200);
  assert.deepEqual(requested, ['/', '/']);
  assert.match(await home.text(), /storefront/);
  assert.match(await product.text(), /storefront/);
});



test('Cloudflare serves clean seller message and settings routes as standalone workspace pages', async () => {
  const { default: worker } = await import('../cloudflare/worker.mjs');
  const originalHTMLRewriter = globalThis.HTMLRewriter;
  // Cloudflare provides HTMLRewriter in production; this route test only needs
  // to verify asset selection, so use an identity transformer in Node.
  globalThis.HTMLRewriter = class {
    on() { return this; }
    transform(response) { return response; }
  };
  const requested = [];
  const env = {
    API_ORIGIN: 'https://shopmore-api.example',
    ASSETS: {
      fetch: async request => {
        requested.push(new URL(request.url).pathname);
        return new Response('seller workspace page', { headers: { 'Content-Type': 'text/html; charset=utf-8' } });
      }
    }
  };
  try {
    const messages = await worker.fetch(new Request('https://shop.example/seller-messages'), env);
    const settings = await worker.fetch(new Request('https://shop.example/seller-settings'), env);
    assert.equal(messages.status, 200);
    assert.equal(settings.status, 200);
    assert.deepEqual(requested, ['/seller-messages', '/seller-settings']);
    assert.match(await messages.text(), /seller workspace page/);
    assert.match(await settings.text(), /seller workspace page/);
  } finally {
    if (originalHTMLRewriter === undefined) delete globalThis.HTMLRewriter;
    else globalThis.HTMLRewriter = originalHTMLRewriter;
  }
});

test('Cloudflare serves clean privacy and terms routes from their static trust pages', async () => {
  const { default: worker } = await import('../cloudflare/worker.mjs');
  const requested = [];
  const env = {
    API_ORIGIN: 'https://shopmore-api.example',
    ASSETS: {
      fetch: async request => {
        requested.push(new URL(request.url).pathname);
        return new Response('trust page');
      }
    }
  };
  const privacy = await worker.fetch(new Request('https://shop.example/privacy'), env);
  const terms = await worker.fetch(new Request('https://shop.example/terms'), env);
  assert.equal(privacy.status, 200);
  assert.equal(terms.status, 200);
  assert.deepEqual(requested, ['/privacy', '/terms']);
  assert.equal(privacy.headers.get('X-Robots-Tag'), 'noindex, nofollow');
  assert.equal(terms.headers.get('X-Robots-Tag'), 'noindex, nofollow');
  assert.match(await privacy.text(), /trust page/);
  assert.match(await terms.text(), /trust page/);
});
