const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

test('AVERENTIA OTP relay is explicitly routed and guarded by a separate shared secret', () => {
  const server = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
  const api = fs.readFileSync(path.join(__dirname, '..', 'api', 'internal', 'averentia', 'send-otp.js'), 'utf8');
  assert.ok(server.includes("'/api/internal/averentia/send-otp': './api/internal/averentia/send-otp.js'"));
  assert.match(api, /AVERENTIA_OTP_RELAY_TOKEN/);
  assert.match(api, /timingSafeEqual/);
  assert.match(api, /req\.method !== 'POST'/);
  assert.match(api, /\^\\d\{6,12\}\$/);
  assert.match(api, /RESEND_API_KEY/);
  assert.match(api, /EMAIL_FROM/);
  assert.match(api, /api\.resend\.com\/emails/);
  assert.doesNotMatch(api, /console\.(?:log|error)\([^)]*\bcode\b/i);
});

test('relay does not allow browser origins or caller-supplied sender fields to control delivery', () => {
  const api = fs.readFileSync(path.join(__dirname, '..', 'api', 'internal', 'averentia', 'send-otp.js'), 'utf8');
  assert.match(api, /authorization/i);
  assert.match(api, /process\.env\.EMAIL_FROM/);
  assert.doesNotMatch(api, /body\.from/);
  assert.doesNotMatch(api, /Access-Control-Allow-Origin/);
});
