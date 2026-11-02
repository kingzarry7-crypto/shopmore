const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

test('owner admin page accurately describes its email magic-link login', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'admin.html'), 'utf8');
  assert.match(html, /secure email link sent to the owner email/i);
  assert.match(html, /Send secure sign-in link/);
  assert.doesNotMatch(html, /phone verification code/i);
  assert.doesNotMatch(html, /admin-code-wrap/);
});
