const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

test('admin dashboard renderTab iterates all tab buttons with the query-all helper', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'admin.html'), 'utf8');
  const start = html.indexOf('<script>');
  const end = html.indexOf('</script>', start + 8);
  const script = html.slice(start + 8, end);
  assert.match(script, /function renderTab\(\)\{[^}]*\$\$\('\.tab'\)\.forEach/);
});

test('admin dashboard inline JavaScript parses successfully', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'admin.html'), 'utf8');
  const start = html.indexOf('<script>');
  const end = html.indexOf('</script>', start + 8);
  assert.ok(start >= 0 && end > start, 'admin inline script should exist');
  assert.doesNotThrow(() => new vm.Script(html.slice(start + 8, end), { filename: 'admin.html:inline-script' }));
});
