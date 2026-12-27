const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');

test('Cloudflare production release deploys the public ShopMore custom-domain Worker', () => {
  const config = JSON.parse(fs.readFileSync(path.join(root, 'wrangler.storefront.jsonc'), 'utf8'));
  const packageJson = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  assert.equal(config.name, 'shopmore-storefront');
  assert.equal(config.main, 'cloudflare/worker.mjs');
  assert.equal(config.keep_vars, true);
  assert.equal(config.vars.API_ORIGIN, 'https://shopmore-production-a2df.up.railway.app');
  assert.deepEqual(
    config.routes.map(route => [route.pattern, route.custom_domain]),
    [['shopmore.best', true], ['www.shopmore.best', true]]
  );
  assert.deepEqual(config.triggers.crons, ['*/5 * * * *']);
  assert.match(packageJson.scripts['deploy:cloudflare'], /wrangler@4\.168\.0 deploy --config wrangler\.jsonc/);
  assert.match(packageJson.scripts['deploy:cloudflare'], /wrangler@4\.168\.0 deploy --config wrangler\.storefront\.jsonc/);
});
