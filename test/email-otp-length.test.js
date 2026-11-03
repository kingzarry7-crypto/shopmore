const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

test('email signup and password recovery accept six-to-ten-digit OTPs', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');

  assert.ok(html.includes('id="auth-email-code" inputmode="numeric" pattern="[0-9]{6,10}" maxlength="10"'));
  assert.ok(html.includes('id="forgot-code" inputmode="numeric" pattern="[0-9]{6,10}" maxlength="10"'));
  assert.ok(html.includes('Enter the email code (6–10 digits).'));
  assert.ok(html.includes('Enter the password reset code (6–10 digits).'));
  assert.ok(html.includes('if(!/^\\d{6,10}$/.test(code))return authError("Enter the email code (6–10 digits).")'));
  assert.ok(html.includes('if(!/^\\d{6,10}$/.test(code))return authError("Enter the password reset code (6–10 digits).")'));
});

test('phone OTP remains six digits', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  assert.ok(html.includes('if(!/^\\d{6}$/.test(code))return authError("Enter the 6-digit code.")'));
});
