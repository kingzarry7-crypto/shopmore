const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');

test('email signup keeps one verification warning with Spam and Junk guidance', () => {
  const html = fs.readFileSync('index.html', 'utf8');
  assert.match(html, /After signing up, check your inbox for your 8-digit code\. If you do not see it, check your Spam or Junk folder/);
  assert.match(html, /authError\("Verification code sent to "\+email\+"\. If you do not see it, check your Spam or Junk folder \(and Promotions, if available\)\. Enter the 8-digit code to finish creating your account\."/);
  assert.doesNotMatch(html, /class="auth-note">Check your inbox for the 8-digit code/);
});
