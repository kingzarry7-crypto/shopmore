const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');

test('private admin page loads store settings script from the published assets directory', () => {
  const admin = read('admin.html');
  const script = read('assets/admin-store-settings.js');
  assert.match(admin, /src=["']\/assets\/admin-store-settings\.js\?/);
  assert.match(script, /data-tab = 'settings'/);
  assert.match(script, /api\('\/api\/admin\/store-settings'/);
});
