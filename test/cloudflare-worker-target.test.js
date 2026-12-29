'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const storefront = JSON.parse(fs.readFileSync(path.join(root, 'wrangler.storefront.jsonc'), 'utf8'));

test('Cloudflare deploy targets the single Worker that owns the ShopMore production routes', () => {
  assert.equal(storefront.name, 'shopmore-storefront');
  assert.equal(storefront.main, 'cloudflare/worker.mjs');
  assert.equal(storefront.workers_dev, true);
  assert.deepEqual(storefront.routes.map(route => route.pattern), ['shopmore.best', 'www.shopmore.best']);
});

test('payment-expiry cron is configured on the sole production storefront Worker', () => {
  assert.deepEqual(storefront.triggers.crons, ['*/5 * * * *']);
});
