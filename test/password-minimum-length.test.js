const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const html = fs.readFileSync(require.resolve('../index.html'), 'utf8');

function functionBody(name, nextName) {
  const start = html.indexOf('function ' + name + '(');
  const end = html.indexOf('function ' + nextName + '(', start + 1);
  assert.notEqual(start, -1, name + ' should exist');
  assert.notEqual(end, -1, nextName + ' should delimit ' + name);
  return html.slice(start, end);
}

test('email signup requires at least eight characters without blocking existing-account login', () => {
  const submit = functionBody('submitEmailAuth', 'startAuthResendCooldown');
  assert.match(submit, /authMode\s*===\s*["']signup["'][\s\S]*?password\.length\s*<\s*8/);
  assert.match(submit, /Password must be at least 8 characters/);
  assert.doesNotMatch(submit, /if\(password\.length<6\)/);
  assert.match(submit, /signInWithPassword\(\{email:email,password:password/);
});

test('email password recovery requires at least eight characters in both reset flows', () => {
  const otpReset = functionBody('verifyPasswordResetOtp', 'showResetPasswordModal');
  const linkReset = functionBody('updatePassword', 'signOut');
  assert.match(otpReset, /p1\.length\s*<\s*8/);
  assert.match(linkReset, /p1\.length\s*<\s*8/);
  assert.match(otpReset, /New password must be at least 8 characters/);
  assert.match(linkReset, /New password must be at least 8 characters/);
});

test('password creation fields tell customers the eight-character minimum', () => {
  assert.ok(html.includes('placeholder="At least 8 characters"'));
  const resetModal = functionBody('showResetPasswordModal', 'updatePassword');
  assert.match(resetModal, /placeholder="At least 8 characters"/);
});

test('phone OTP length and existing email password login remain unchanged', () => {
  assert.ok(html.includes('if(!/^\\d{6}$/.test(code))return authError("Enter the 6-digit code.")'));
  assert.ok(html.includes('signInWithPassword({email:email,password:password,options:{captchaToken:requireShopMoreCaptchaToken()}})'));
});
