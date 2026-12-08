const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

test('signup email OTP resend uses Supabase signup resend and requires eight digits', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  assert.ok(html.includes('id="auth-email-code" inputmode="numeric" pattern="[0-9]{8}" maxlength="8"'));
  assert.match(html, /verifyOtp\(\{email:pendingEmailSignup\.email,token:code,type:"signup"\}\)/);
  assert.match(html, /resend\(\{type:"signup",email:pendingEmailSignup\.email\},\{captchaToken:requireShopMoreCaptchaToken\(\)\}\)/);
  assert.match(html, /if\(!\/\^\\d\{8\}\$\/\.test\(code\)\).*8-digit email code/);
  assert.match(html, /startAuthResendCooldown\(document\.getElementById\("auth-email-resend"\),"signup"\)/);
});

test('forgot password sends, resends, verifies the configured recovery OTP, then updates password', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  assert.ok(html.includes('id="forgot-code" inputmode="numeric" pattern="[0-9]{6,8}" maxlength="8"'));
  assert.match(html, /resetPasswordForEmail\(pendingPasswordResetEmail,\{captchaToken:requireShopMoreCaptchaToken\(\)\}\)/);
  assert.match(html, /verifyOtp\(\{email:pendingPasswordResetEmail,token:code,type:"recovery"\}\)/);
  assert.match(html, /if\(!\/\^\\d\{6,8\}\$\/\.test\(code\)\).*password reset code from your email/);
  assert.match(html, /updateUser\(\{password:p1\}\)/);
  assert.match(html, /startAuthResendCooldown\(document\.getElementById\("forgot-resend"\),"recovery"\)/);
});

test('auth resend buttons apply a 60-second cooldown and surface provider rate limits', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  assert.match(html, /Date\.now\(\)\+60000/);
  assert.match(html, /rate limit\|too many requests/);
});
