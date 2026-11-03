const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const html = fs.readFileSync(path.join(__dirname, '..', 'admin.html'), 'utf8');
const start = html.indexOf('<script>');
const end = html.indexOf('</script>', start + 8);
const script = html.slice(start + 8, end);

test('View profile clicks are delegated from the persistent customer rows container', () => {
  assert.match(
    script,
    /const rows=\$\('#customer-rows'\);if\(rows\)rows\.onclick=e=>\{const button=e\.target\.closest\('\[data-customer-view\]'\);if\(button\)loadCustomerProfile\(button\.dataset\.customerView\)\}/
  );
  assert.doesNotMatch(script, /\$\$\('\[data-customer-view\]'\)\.forEach\(button=>button\.onclick/);
});
