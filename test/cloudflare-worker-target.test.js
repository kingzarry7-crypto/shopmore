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
