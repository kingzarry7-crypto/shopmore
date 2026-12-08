const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const worker = fs.readFileSync(path.join(__dirname, '..', 'cloudflare', 'worker.mjs'), 'utf8');

test('standalone B2B pages bypass the storefront SPA shell', () => {
  assert.match(worker, /const isBusinessPage = \['\/supplier-application', '\/seller-dashboard', '\/supplier-listings', '\/supplier-orders', '\/wholesale'\]\.includes\(url\.pathname\)/);
  assert.match(worker, /const isAppRoute = !isTrustPage && !isBusinessPage &&/);
});

test('B2B static route allowlist covers both registration and buyer workspaces', () => {
  for (const route of ['/supplier-application', '/seller-dashboard', '/supplier-listings', '/supplier-orders', '/seller-messages', '/seller-settings', '/wholesale']) {
    assert.ok(worker.includes("'" + route + "'"), 'Missing static B2B route: ' + route);
  }
});
