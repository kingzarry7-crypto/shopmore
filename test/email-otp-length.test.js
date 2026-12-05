const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

test('email signup keeps eight digits while password recovery accepts the configured six-to-eight-digit OTP', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  assert.ok(html.includes('id="auth-email-code" inputmode="numeric" pattern="[0-9]{8}" maxlength="8"'));
  assert.ok(html.includes('id="forgot-code" inputmode="numeric" pattern="[0-9]{6,8}" maxlength="8"'));
  assert.ok(html.includes('8-digit email code'));
  assert.ok(html.includes('Password reset code'));
  assert.ok(html.includes('if(!/^\\d{8}$/.test(code))return authError("Enter the 8-digit email code.")'));
  assert.ok(html.includes('if(!/^\\d{6,8}$/.test(code))return authError("Enter the password reset code from your email.")'));
});

test('phone OTP remains six digits', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  assert.ok(html.includes('if(!/^\\d{6}$/.test(code))return authError("Enter the 6-digit code.")'));
});
