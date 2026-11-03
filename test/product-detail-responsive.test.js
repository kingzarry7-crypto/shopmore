const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const html = fs.readFileSync(require.resolve('../index.html'), 'utf8');
test('product detail layout has responsive mobile styles', () => {
  assert.match(html, /@media\\s*\\(max-width:\\s*720px\\)/);
});
