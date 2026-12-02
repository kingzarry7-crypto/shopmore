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

test('owner OTP endpoint uses a shared database rate limiter and fails closed', () => {
  const api = fs.readFileSync(path.join(__dirname, '..', 'api', 'admin', 'auth', 'send-code.js'), 'utf8');
  assert.ok(api.includes("require('node:crypto')"));
  assert.ok(api.includes("'/rest/v1/rpc/consume_owner_otp_rate_limit'"));
  assert.ok(api.includes("createHmac('sha256', SERVICE_KEY)"));
  assert.ok(api.includes('Owner OTP rate-limit check failed'));
  assert.ok(!api.includes('new Map()'));
  assert.ok(!api.includes('emailCooldowns'));
  assert.ok(!api.includes('ipWindows'));
  assert.ok(!api.includes("x-forwarded-for"));
  assert.ok(api.includes("require('../../_ai-rate-limit')"));
  assert.ok(api.includes('requestIp(req)'));
  assert.ok(api.includes('Could not send the owner sign-in code'));
});

test('owner OTP shared limiter migration is atomic and service-role only', () => {
  const migration = fs.readFileSync(path.join(__dirname, '..', 'supabase', 'migrations', '20261202170000_owner_otp_shared_rate_limit.sql'), 'utf8');
  assert.ok(migration.includes('pg_advisory_xact_lock'));
  assert.ok(migration.includes('interval \'60 seconds\''));
  assert.ok(migration.includes('interval \'1 hour\''));
  assert.ok(migration.includes('request_count >= 10'));
  assert.ok(migration.includes('enable row level security'));
  assert.ok(migration.includes('owner_otp_rate_limits_expiry_idx'));
  assert.ok(migration.includes('limit 100'));
  assert.ok(migration.includes('to service_role'));
  assert.ok(migration.includes('revoke all on function'));
});

test('server exposes the owner OTP endpoint only through its explicit API route', () => {
  const server = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
  assert.ok(server.includes("'/api/admin/auth/send-code': './api/admin/auth/send-code.js'"));
});
