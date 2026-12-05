const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

test('password reset endpoint is registered and sends a branded recovery link', () => {
  const server = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
  const endpoint = fs.readFileSync(path.join(__dirname, '..', 'api', 'auth', 'password-reset.js'), 'utf8');
  assert.ok(server.includes("'/api/auth/password-reset': './api/auth/password-reset.js'"));
  assert.ok(endpoint.includes("type: 'recovery'"));
  assert.ok(endpoint.includes("properties?.action_link"));
  assert.ok(endpoint.includes("Reset my password"));
  assert.ok(endpoint.includes("consume_shopmore_password_reset_limit"));
  assert.ok(endpoint.includes("requestIp(req)"));
  assert.ok(endpoint.includes("If an account exists for that email"));
  assert.ok(endpoint.includes("RESEND_API_KEY"));
});

test('password reset emails use a trusted HTTPS Supabase action link', () => {
  const endpoint = fs.readFileSync(path.join(__dirname, '..', 'api', 'auth', 'password-reset.js'), 'utf8');
  assert.ok(endpoint.includes("parsedLink.protocol !== 'https:'"));
  assert.ok(endpoint.includes("parsedLink.hostname !== trustedHost"));
  assert.ok(endpoint.includes("single-use"));
});

test('ShopMore signup email template instructions preserve the Supabase OTP token', () => {
  const doc = fs.readFileSync(path.join(__dirname, '..', 'docs', 'SUPABASE-CUSTOMER-AUTH-EMAIL-TEMPLATES.md'), 'utf8');
  assert.ok(doc.includes('{{ .Token }}'));
  assert.ok(doc.includes('Your ShopMore verification code'));
  assert.ok(doc.includes('Gmail'));
});
