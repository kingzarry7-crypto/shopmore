const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

test('signup email OTP resend remains an eight-digit verification flow', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  assert.ok(html.includes('id="auth-email-code" inputmode="numeric" pattern="[0-9]{8}" maxlength="8"'));
  assert.match(html, /verifyOtp\(\{email:pendingEmailSignup\.email,token:code,type:"signup"\}\)/);
  assert.match(html, /resend\(\{type:"signup",email:pendingEmailSignup\.email\}\)/);
  assert.match(html, /startAuthResendCooldown\(document\.getElementById\("auth-email-resend"\),"signup"\)/);
});

test('forgot password sends a secure recovery link to the ShopMore SPA root', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  assert.match(html, /resetPasswordForEmail\(email,\{redirectTo:"https:\/\/shopmore\.best\/"\}\)/);
  assert.match(html, /Send reset link/);
  assert.match(html, /_e==="PASSWORD_RECOVERY"/);
  assert.match(html, /function showResetPasswordModal\(\)/);
  assert.match(html, /updateUser\(\{password:p1\}\)/);
  assert.doesNotMatch(html, /id="forgot-code"/);
  assert.doesNotMatch(html, /verifyPasswordResetOtp/);
});

test('auth resend buttons apply a 60-second cooldown and surface provider rate limits', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  assert.match(html, /Date\.now\(\)\+60000/);
  assert.match(html, /rate limit\|too many requests/);
});
