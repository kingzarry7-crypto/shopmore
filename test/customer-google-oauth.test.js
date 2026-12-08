const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

test('customer login and signup expose Google OAuth without changing email and phone auth', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  assert.ok(html.includes('id="auth-google"'));
  assert.ok(html.includes('Continue with Google'));
  assert.match(html, /var google=document\.getElementById\("auth-google"\);if\(google\)google\.onclick=signInWithGoogle/);
  assert.match(html, /signInWithOAuth\(\{provider:"google",options:\{redirectTo:redirectTo\}\}\)/);
  assert.match(html, /window\.location\.origin\+window\.location\.pathname\+window\.location\.search/);
  assert.ok(html.includes('client.auth.signInWithPassword') || html.includes('sb.auth.signInWithPassword'));
  assert.ok(html.includes('signInWithOtp'));
});

test('Google OAuth button is hidden on password reset form', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  assert.match(html, /authMode==="forgot"\?"":'<div class="auth-google-separator"/);
});
