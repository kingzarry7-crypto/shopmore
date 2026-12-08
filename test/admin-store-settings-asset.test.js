const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');

test('private admin page loads store settings script from the published assets directory', () => {
  const admin = read('admin.html');
  const script = read('assets/admin-store-settings.js');
  assert.match(admin, /src=["']\/assets\/admin-store-settings\.js\?/);
  assert.match(admin, /<button class="tab" data-tab="settings">Store settings<\/button>/, 'Store settings must be present in the admin HTML navigation without relying on JavaScript injection');
  assert.match(admin, /tab==='settings'\?/,'The main admin tab router must render a dedicated Store & Checkout settings loading state, not fall through to Customers');
  assert.match(admin, /loadAdminStoreSettings/,'The main admin tab router must call the actual settings loader');
  assert.match(script, /window\.loadAdminStoreSettings\s*=\s*load/,'The settings asset must expose its real loader to the admin router');
  assert.match(script, /data-tab = 'settings'/);
  assert.match(script, /api\('\/api\/admin\/store-settings'/);
  for (const field of ['shipping_fee','free_shipping_from','delivery_areas','popup_image_url','flash_text_lines','social_linkedin_url']) assert.ok(script.includes(field), 'Store settings must retain '+field);
});
