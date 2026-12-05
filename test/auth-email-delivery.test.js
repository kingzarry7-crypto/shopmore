const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

test('password reset endpoint is registered and sends a branded recovery link', () => {
  const server = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
  const endpoint = fs.readFileSync(path.join(__dirname, '..', 'api', 'auth', 'password-reset.js'), 'utf8');
  assert.match(server, /'\\/api\\/auth\\/password-reset': '\\.\\/api\\/auth\\/password-reset\\.js'/);
  assert.match(endpoint, /type: 'recovery'/);
  assert.match(endpoint, /properties\\?\\.action_link/);
  assert.match(endpoint, /Reset my password/);
  assert.match(endpoint, /consume_shopmore_password_reset_limit/);
  assert.match(endpoint, /requestIp\\(req\\)/);
  assert.match(endpoint, /If an account exists for that email/);
  assert.match(endpoint, /RESEND_API_KEY/);
});

test('password reset emails use a trusted HTTPS Supabase action link', () => {
  const endpoint = fs.readFileSync(path.join(__dirname, '..', 'api', 'auth', 'password-reset.js'), 'utf8');
  assert.match(endpoint, /parsedLink\\.protocol !== 'https:'/);
  assert.match(endpoint, /parsedLink\\.hostname !== trustedHost/);
  assert.match(endpoint, /single-use/);
});

test('ShopMore signup email template instructions preserve the Supabase OTP token', () => {
  const doc = fs.readFileSync(path.join(__dirname, '..', 'docs', 'SUPABASE-CUSTOMER-AUTH-EMAIL-TEMPLATES.md'), 'utf8');
  assert.ok(doc.includes('{{ .Token }}'));
  assert.ok(doc.includes('Your ShopMore verification code'));
  assert.ok(doc.includes('Gmail'));
});
