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

test('admin login errors have a visible live region and a safe fallback', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'admin.html'), 'utf8');
  assert.match(html, /id="auth-error"[^>]*role="alert"[^>]*aria-live="polite"/);
  assert.match(html, /function err\(t\)\{const e=\$\('#auth-error'\);if\(e\)/);
});

test('owner admin login uses a numeric email OTP instead of a clickable magic link', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'admin.html'), 'utf8');
  assert.match(html, /id="admin-code-wrap"[^>]*hidden/);
  assert.match(html, /id="admin-otp-code"[^>]*inputmode="numeric"[^>]*maxlength="8"/);
  assert.match(html, /verifyOtp\(\{email:pending,token:code,type:"email"\}\)/);
  assert.match(html, /signInWithOtp\(\{email:pending,options:\{shouldCreateUser:false\}\}\)/);
  assert.doesNotMatch(html, /emailRedirectTo:/);
  assert.match(html, /One-time sign-in code/);
});
