const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

test('signup email OTP remains Supabase-managed and requires eight digits', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  assert.ok(html.includes('id="auth-email-code" inputmode="numeric" pattern="[0-9]{8}" maxlength="8"'));
  assert.match(html, /verifyOtp\\(\\{email:pendingEmailSignup\\.email,token:code,type:"signup"\\}\\)/);
  assert.match(html, /resend\\(\\{type:"signup",email:pendingEmailSignup\\.email\\}\\)/);
  assert.match(html, /startAuthResendCooldown\\(document\\.getElementById\\("auth-email-resend"\\),"signup"\\)/);
});

test('forgot password requests a branded reset link instead of an OTP', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  assert.ok(html.includes('Send password reset link'));
  assert.match(html, /api\\("\\/api\\/auth\\/password-reset",\\{email:email\\}\\)/);
  assert.match(html, /PASSWORD_RECOVERY/);
  assert.match(html, /function showResetPasswordModal\\(\\)/);
  assert.doesNotMatch(html, /forgot-code|verifyPasswordResetOtp|resendPasswordReset|pendingPasswordResetEmail/);
});

test('auth resend buttons retain the 60-second signup cooldown', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  assert.match(html, /Date\\.now\\(\\)\\+60000/);
  assert.match(html, /rate limit\\|too many requests/);
});
