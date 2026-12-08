const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

test('owner admin page uses email and password sign-in with a separate recovery-code step', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'admin.html'), 'utf8');
  assert.match(html, /Sign in with your owner email and password/i);
  assert.match(html, /id="admin-identifier" type="email"/);
  assert.match(html, /id="admin-password" type="password" autocomplete="current-password"/);
  assert.match(html, /id="admin-password-login"/);
  assert.match(html, /Only an account on the server-side <code>ADMIN_EMAILS<\/code> allowlist/);
  assert.match(html, /id="admin-password-reset-code"/);
});

test('owner login uses Supabase password auth and keeps a persistent refreshable session', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'admin.html'), 'utf8');
  assert.ok(html.includes("sb.auth.signInWithPassword({email,password,options:{captchaToken:requireAdminCaptchaToken()}})"));
  assert.ok(html.includes('id="admin-turnstile"'));
  assert.ok(html.includes('function mountAdminTurnstile()'));
  assert.ok(html.includes('function requireAdminCaptchaToken()'));
  assert.ok(html.includes('autoRefreshToken:true,persistSession:true,detectSessionInUrl:true'));
  assert.ok(html.includes("fetch('/api/me',{headers:{Authorization:'Bearer '+t}}"));
  assert.ok(html.includes("if(!r.ok||!j.isAdmin)"));
  assert.ok(html.includes("$('#admin-password-login').onclick=loginAdminWithPassword"));
});

test('owner can request and verify an 8-digit password reset code before setting a new password', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'admin.html'), 'utf8');
  assert.ok(html.includes('sb.auth.resetPasswordForEmail(email,{captchaToken:requireAdminCaptchaToken()})'));
  assert.ok(html.includes('id="admin-password-reset-code" type="text" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{8}" maxlength="8" minlength="8"'));
  assert.ok(html.includes("sb.auth.verifyOtp({email:pendingPasswordResetEmail,token:code,type:'recovery'})"));
  assert.ok(html.includes("Enter the complete 8-digit code from your email."));
  assert.ok(html.includes("$('#admin-password-reset-email').textContent=email"));
  assert.ok(html.includes("$('#admin-password-verify-code').onclick=verifyAdminPasswordResetCode"));
  assert.ok(html.includes("type:'recovery'"));
  assert.ok(html.includes("get('type')==='recovery'")); // legacy reset links remain supported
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
  assert.ok(html.includes("if(allowed===false)await sb.auth.signOut()"));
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
