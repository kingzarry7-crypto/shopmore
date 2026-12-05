const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

test('signup shows the email verification guidance only in the single status warning', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  assert.doesNotMatch(html, /class="auth-note">Check your inbox for the 8-digit code/);
  assert.match(html, /authError\("Verification code sent to "\+email/);
  assert.match(html, /Enter the 8-digit code to finish creating your account\./);
});
