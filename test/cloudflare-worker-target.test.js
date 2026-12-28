'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const wrangler = JSON.parse(fs.readFileSync(path.join(root, 'wrangler.jsonc'), 'utf8'));

test('Cloudflare deploy targets the Worker that owns the ShopMore production route', () => {
  assert.equal(wrangler.name, 'shopmore');
  assert.equal(wrangler.main, 'cloudflare/worker.mjs');
});


test('payment-expiry cron is configured on only the production-domain Worker', () => {
  const storefront = JSON.parse(fs.readFileSync(path.join(root, 'wrangler.storefront.jsonc'), 'utf8'));
  assert.equal(wrangler.triggers, undefined);
  assert.deepEqual(storefront.triggers.crons, ['*/5 * * * *']);
  assert.ok(storefront.routes.some(route => route.pattern === 'shopmore.best' && route.custom_domain));
});
