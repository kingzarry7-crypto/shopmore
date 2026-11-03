const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

test('owner admin page describes its one-time email code login', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'admin.html'), 'utf8');
  assert.match(html, /one-time email code sent to the owner email/i);
  assert.match(html, /Send secure sign-in code/);
  assert.match(html, /Only the owner email listed in <code>ADMIN_EMAILS<\/code>/);
  assert.doesNotMatch(html, /secure email link sent to the owner email/i);
});

test('owner admin login sends and verifies an eight-digit server-delivered email OTP', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'admin.html'), 'utf8');
  assert.match(html, /id="admin-code-wrap"[^>]*hidden/);
  assert.match(html, /id="admin-otp-code"[^>]*inputmode="numeric"[^>]*maxlength="8"/);
  assert.ok(html.includes("fetch('/api/admin/auth/send-code'"));
  assert.ok(html.includes("verifyOtp({email:pending,token:code,type:'magiclink'})"));
  assert.ok(!html.includes('sb.auth.signInWithOtp'));
  assert.match(html, /One-time sign-in code/);
});

test('expired legacy admin magic-link callbacks are cleared and offer a fresh code', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'admin.html'), 'utf8');
  assert.ok(html.includes('function readAuthCallbackError()'));
  assert.ok(html.includes("params.get('error_code')"));
  assert.ok(html.includes("window.history.replaceState(null,'',window.location.pathname+window.location.search)"));
  assert.ok(html.includes('old sign-in link has expired or was already used'));
});

test('admin dashboard still verifies the authenticated user against the owner API', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'admin.html'), 'utf8');
  assert.ok(html.includes("fetch('/api/me',{headers:{Authorization:'Bearer '+t}})"));
  assert.ok(html.includes("if(!r.ok||!j.isAdmin)return err"));
});

test('admin login errors have a visible live region and a safe fallback', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'admin.html'), 'utf8');
  assert.ok(html.includes('id="auth-error" class="notice hidden" role="alert" aria-live="polite"'));
  assert.ok(html.includes("function err(t){const e=$('#auth-error');if(e)"));
});

test('owner OTP resend is throttled and code verification stays bound to the requested email', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'admin.html'), 'utf8');
  assert.ok(html.includes('function startAdminOtpCooldown()'));
  assert.ok(html.includes('adminOtpCooldownUntil=Date.now()+60000'));
  assert.ok(html.includes('Please wait before requesting another sign-in code'));
  assert.ok(html.includes('The owner email changed. Send a new code to the current email first'));
});

test('owner code delivery uses a private server-side Resend endpoint instead of Supabase email templates', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'admin.html'), 'utf8');
  const server = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
  assert.ok(server.includes("'/api/admin/auth/send-code': './api/admin/auth/send-code.js'"));
  assert.ok(html.includes("fetch('/api/admin/auth/send-code'"));
  assert.ok(!html.includes('sb.auth.signInWithOtp'));
});
