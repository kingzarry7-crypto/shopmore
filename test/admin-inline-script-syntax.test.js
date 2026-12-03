const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

test('admin dashboard renderTab iterates all tab buttons with the query-all helper', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'admin.html'), 'utf8');
  const scripts = html.split('<script>').slice(1).map(part => part.split('</script>')[0]);
  const script = scripts.join('\n');
  assert.ok(script.includes("function renderTab(){renderStats();$$('.tab').forEach"), 'renderTab should bind all dashboard tabs');
});

test('all admin dashboard inline JavaScript parses successfully', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'admin.html'), 'utf8');
  const scripts = html.split('<script>').slice(1).map(part => part.split('</script>')[0]);
  assert.ok(scripts.length > 0, 'admin inline scripts should exist');
  for (const [index, script] of scripts.entries()) {
    assert.doesNotThrow(() => new vm.Script(script, { filename: 'admin.html:inline-script-' + index }));
  }
});
