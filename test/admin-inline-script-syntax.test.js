const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

test('admin dashboard inline JavaScript parses successfully', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'admin.html'), 'utf8');
  const match = html.match(/<script>([\\s\\S]*?)<\\/script>/i);
  assert.ok(match, 'admin inline script should exist');
  assert.doesNotThrow(() => new vm.Script(match[1], { filename: 'admin.html:inline-script' }));
});
