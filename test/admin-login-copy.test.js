const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

test('owner admin page uses email and password sign-in instead of one-time codes', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'admin.html'), 'utf8');
  assert.match(html, /Sign in with your owner email and password/i);
  assert.match(html, /id="admin-identifier" type="email"/);
  assert.match(html, /id="admin-password" type="password" autocomplete="current-password"/);
  assert.match(html, /id="admin-password-login"/);
  assert.match(html, /Only an account on the server-side <code>ADMIN_EMAILS<\/code> allowlist/);
  assert.doesNotMatch(html, /admin-otp-code|send-admin-otp|verify-admin-otp|one-time email code/i);
});

test('owner login uses Supabase password auth and keeps a persistent refreshable session', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'admin.html'), 'utf8');
  assert.ok(html.includes('sb.auth.signInWithPassword({email,password})'));
  assert.ok(html.includes('autoRefreshToken:true,persistSession:true,detectSessionInUrl:true'));
  assert.ok(html.includes("fetch('/api/me',{headers:{Authorization:'Bearer '+t}}"));
  assert.ok(html.includes("if(!r.ok||!j.isAdmin)"));
  assert.ok(html.includes("$('#admin-password-login').onclick=loginAdminWithPassword"));
});

test('owner can request a password reset and set a new password from the recovery callback', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'admin.html'), 'utf8');
  assert.ok(html.includes('sb.auth.resetPasswordForEmail(email,{redirectTo})'));
  assert.ok(html.includes('window.location.origin+window.location.pathname'));
  assert.ok(html.includes("get('type')==='recovery'"));
  assert.ok(html.includes("event==='PASSWORD_RECOVERY'"));
  assert.ok(html.includes("sb.auth.updateUser({password})"));
  assert.ok(html.includes('password.length<10'));
  assert.ok(html.includes('password!==confirm'));
  assert.ok(html.includes("$('#admin-password-reset').onclick=requestAdminPasswordReset"));
  assert.ok(html.includes("$('#admin-save-password').onclick=saveAdminPassword"));
});

test('password reset and login remain gated by the server-side admin check', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'admin.html'), 'utf8');
  assert.ok(html.includes('const allowed=await checkAdmin(data.session.access_token)'));
  assert.ok(html.includes("if(!r.ok||!j.isAdmin){err(j.error||'This account is not an admin.');return false}"));
  assert.ok(html.includes("if(!allowed)await sb.auth.signOut()"));
});


test('admin login loads the Supabase SDK with a CDN fallback before initializing auth', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'admin.html'), 'utf8');
  assert.match(html, /async function loadSupabaseSdk\(\)/);
  assert.match(html, /cdn\.jsdelivr\.net\/npm\/@supabase\/supabase-js@2/);
  assert.match(html, /unpkg\.com\/@supabase\/supabase-js@2/);
  assert.match(html, /await loadSupabaseSdk\(\)/);
  assert.doesNotMatch(html, /<script src="https:\/\/cdn\.jsdelivr\.net\/npm\/@supabase\/supabase-js@2"><\/script>/);
});

test('admin auth callback error is initialized before auth startup reads it', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'admin.html'), 'utf8');
  assert.match(html, /function readAuthCallbackError\(\)/);
  assert.match(html, /let authCallbackError\s*=\s*readAuthCallbackError\(\)/);
  assert.ok(html.indexOf('let authCallbackError=readAuthCallbackError()') < html.indexOf('async function init()'));
});
