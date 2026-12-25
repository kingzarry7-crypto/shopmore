const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');

test('admin exposes a saved Gadget Spotlight manager with a three-product limit', () => {
  const admin = read('admin.html');
  assert.match(admin, /data-tab="gadget-spotlight"/);
  assert.match(admin, /function gadgetSpotlightView\(/);
  assert.match(admin, /loadGadgetSpotlight\(/);
  assert.match(admin, /Save Gadget Spotlight/);
  assert.match(admin, /gadget-spotlight-product/);
});

test('Gadget Spotlight selection is saved through an admin-only API', () => {
  const endpoint = read('api/admin/gadget-spotlight.js');
  assert.match(endpoint, /requireAdmin\(req, res\)/);
  assert.match(endpoint, /gadget_spotlight_product_ids/);
  assert.match(endpoint, /length > 3/);
  assert.match(endpoint, /gadget_spotlight_enabled/);
});

test('homepage uses the saved spotlight order and does not show fallback slides after an explicit clear', () => {
  const home = read('index.html');
  const productsApi = read('api/products.js');
  assert.match(home, /gadgetSpotlightConfig/);
  assert.match(productsApi, /gadget_spotlight_product_ids/);
  assert.match(productsApi, /gadgetSpotlight/);
  assert.match(home, /gadgetAdvertisingHeroMarkup\(products\)/);
  assert.match(home, /if\(!selected\)fallbacks\.forEach/);
});

test('Gadget Spotlight save action stays available above the product list and uses an allowed update method', () => {
  const admin = read('admin.html');
  const endpoint = read('api/admin/gadget-spotlight.js');
  const view = admin.slice(admin.indexOf('function gadgetSpotlightView('), admin.indexOf('async function loadGadgetSpotlight('));
  assert.ok(view.indexOf('gadget-spotlight-save') < view.indexOf('gadget-spotlight-products'));
  assert.doesNotMatch(view, /gadget-spotlight-reset|Discard changes/);
  assert.match(admin, /api\('\/api\/admin\/gadget-spotlight',[\s\S]{0,100},'PATCH'\)/);
  assert.match(admin, /gadget-spotlight-actions/);
  assert.match(endpoint, /req\.method !== 'POST'/);\n  assert.match(endpoint, /req\.method !== 'PATCH'/);
});
