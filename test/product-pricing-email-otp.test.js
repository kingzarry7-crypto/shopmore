const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const html = fs.readFileSync(require.resolve('../index.html'), 'utf8');

test('product detail shows a higher old price before the live price and includes OFF in the discount label', () => {
  assert.ok(html.includes('Number(p.oldPrice)>displayPrice?\'<span class="old"'));
  assert.ok(html.includes('text-decoration:line-through;color:var(--muted)'));
  assert.ok(html.includes("discountPercent+'% OFF</span>'"));
});
test('email signup code field and verification require eight digits', () => {
  assert.ok(html.includes('8-digit email verification code'));
  assert.ok(html.includes('pattern="[0-9]{8}" maxlength="8"'));
  assert.ok(html.includes('if(!/^\\d{8}$/.test(code))return authError("Enter the 8-digit email code.")'));
});

test('password recovery requests a reset link instead of an email OTP', () => {
  assert.ok(html.includes('Send password reset link'));
  assert.ok(html.includes('requestPasswordResetLink(email)'));
  assert.ok(html.includes('PASSWORD_RECOVERY'));
  assert.ok(!html.includes('forgot-code'));
});
