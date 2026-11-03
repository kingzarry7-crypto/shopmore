const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

test('owner OTP endpoint is restricted to configured and pre-allowlisted owner accounts', () => {
  const api = fs.readFileSync(path.join(__dirname, '..', 'api', 'admin', 'auth', 'send-code.js'), 'utf8');
  assert.match(api, /isConfiguredAdmin\(email\)/);
  assert.match(api, /admin_allowlist\?select=user_id&email=eq\./);
  assert.match(api, /if\(!Array\.isArray\(allowedRows\)\|\|allowedRows\.length!==1\)/);
  assert.match(api, /type: 'magiclink'/);
});

test('owner OTP endpoint sends only the generated code through the configured Resend sender', () => {
  const api = fs.readFileSync(path.join(__dirname, '..', 'api', 'admin', 'auth', 'send-code.js'), 'utf8');
  assert.match(api, /properties\?\.email_otp/);
  assert.match(api, /RESEND_API_KEY/);
  assert.match(api, /EMAIL_FROM/);
  assert.match(api, /https:\/\/api\.resend\.com\/emails/);
  assert.match(api, /Idempotency-Key/);
  assert.match(api, /Shop More owner sign-in code/);
  assert.doesNotMatch(api, /ConfirmationURL|action_link/);
});

test('owner OTP endpoint rate-limits both email and source IP and fails closed on delivery errors', () => {
  const api = fs.readFileSync(path.join(__dirname, '..', 'api', 'admin', 'auth', 'send-code.js'), 'utf8');
  assert.match(api, /emailCooldowns\.set\(email, now \+ 60 \* 1000\)/);
  assert.match(api, /window\.count >= 10/);
  assert.match(api, /SUPABASE could not generate the owner OTP/);
  assert.match(api, /Could not send the owner sign-in code/);
});

test('server exposes the owner OTP endpoint only through its explicit API route', () => {
  const server = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
  assert.match(server, /'\/api\/admin\/auth\/send-code': '\.\/api\/admin\/auth\/send-code\.js'/);
});
