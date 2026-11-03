const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

test('owner OTP endpoint is restricted to configured and pre-allowlisted owner accounts', () => {
  const api = fs.readFileSync(path.join(__dirname, '..', 'api', 'admin', 'auth', 'send-code.js'), 'utf8');
  assert.ok(api.includes('isConfiguredAdmin(email)'));
  assert.ok(api.includes('/rest/v1/admin_allowlist?select=user_id&email=eq.'));
  assert.ok(api.includes('if (!Array.isArray(allowedRows) || allowedRows.length !== 1)'));
  assert.ok(api.includes("type: 'magiclink'"));
});

test('owner OTP endpoint sends only the generated code through the configured Resend sender', () => {
  const api = fs.readFileSync(path.join(__dirname, '..', 'api', 'admin', 'auth', 'send-code.js'), 'utf8');
  assert.ok(api.includes('generatedBody.properties?.email_otp'));
  assert.ok(api.includes('RESEND_API_KEY'));
  assert.ok(api.includes('EMAIL_FROM'));
  assert.ok(api.includes('https://api.resend.com/emails'));
  assert.ok(api.includes('Idempotency-Key'));
  assert.ok(api.includes('Shop More owner sign-in code'));
  assert.ok(!api.includes('ConfirmationURL'));
  assert.ok(!api.includes('action_link'));
});

test('owner OTP endpoint rate-limits both email and source IP and fails closed on delivery errors', () => {
  const api = fs.readFileSync(path.join(__dirname, '..', 'api', 'admin', 'auth', 'send-code.js'), 'utf8');
  assert.ok(api.includes('emailCooldowns.set(email, now + 60 * 1000)'));
  assert.ok(api.includes('window.count >= 10'));
  assert.ok(api.includes('Supabase could not generate the owner OTP'));
  assert.ok(api.includes('Could not send the owner sign-in code'));
});

test('server exposes the owner OTP endpoint only through its explicit API route', () => {
  const server = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
  assert.ok(server.includes("'/api/admin/auth/send-code': './api/admin/auth/send-code.js'"));
});
