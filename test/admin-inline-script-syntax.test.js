const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

test('admin dashboard renderTab iterates all tab buttons with the query-all helper', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'admin.html'), 'utf8');
  const scripts = Array.from(html.matchAll(/<script>([\\s\\S]*?)<\\/script>/g), match => match[1]).join('\\n');
  assert.match(scripts, /function renderTab\(\)\{[^}]*\$\$\('\.tab'\)\.forEach/);
});

test('admin dashboard inline JavaScript parses successfully', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'admin.html'), 'utf8');
  const scripts = Array.from(html.matchAll(/<script>([\\s\\S]*?)<\\/script>/g), match => match[1]);
  assert.ok(scripts.length > 0, 'admin inline scripts should exist');
  for (const [index, script] of scripts.entries()) {
    assert.doesNotThrow(() => new vm.Script(script, { filename: 'admin.html:inline-script-' + index }));
  }
});
