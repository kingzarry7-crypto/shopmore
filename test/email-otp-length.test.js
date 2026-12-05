const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

test('email signup verification requires exactly eight digits', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  assert.ok(html.includes('id="auth-email-code" inputmode="numeric" pattern="[0-9]{8}" maxlength="8"'));
  assert.ok(html.includes('8-digit email code'));
  assert.ok(html.includes('if(!/^\\\\d{8}$/.test(code))return authError("Enter the 8-digit email code.")'));
});

test('forgot password uses email links and keeps the link recovery handler', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  assert.ok(html.includes('Send password reset link'));
  assert.ok(html.includes('PASSWORD_RECOVERY'));
  assert.ok(html.includes('function updatePassword()'));
  assert.ok(!html.includes('forgot-code'));
});

test('phone OTP remains six digits', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  assert.ok(html.includes('if(!/^\\\\d{6}$/.test(code))return authError("Enter the 6-digit code.")'));
});
