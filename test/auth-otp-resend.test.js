const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

test('signup email OTP remains Supabase-managed and requires eight digits', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  assert.ok(html.includes('id="auth-email-code" inputmode="numeric" pattern="[0-9]{8}" maxlength="8"'));
  assert.ok(html.includes('verifyOtp({email:pendingEmailSignup.email,token:code,type:"signup"})'));
  assert.ok(html.includes('resend({type:"signup",email:pendingEmailSignup.email})'));
  assert.ok(html.includes('startAuthResendCooldown(document.getElementById("auth-email-resend"),"signup")'));
});

test('forgot password requests a branded reset link instead of an OTP', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  assert.ok(html.includes('Send password reset link'));
  assert.ok(html.includes('requestPasswordResetLink(email)'));
  assert.ok(html.includes('PASSWORD_RECOVERY'));
  assert.ok(html.includes('function showResetPasswordModal()'));
  assert.ok(!html.includes('forgot-code'));
  assert.ok(!html.includes('verifyPasswordResetOtp'));
});

test('auth resend buttons retain the 60-second signup cooldown', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  assert.ok(html.includes('Date.now()+60000'));
  assert.ok(html.includes('rate limit|too many requests'));
});
