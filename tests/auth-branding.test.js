const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');

test('login and sign-up share visible ShopMore logo and wordmark', () => {
  assert.match(html, /r\\.innerHTML=''<div class="modal auth-modal"><a class="auth-brand-lockup"/);
  assert.match(html, /src="\\/assets\\/shop-more-logo\\.svg" alt="ShopMore logo"/);
  assert.match(html, /<span>SHOP MORE<\\/span><\\/a><h2>'\\+\\(authMode===/);
});

test('authentication branding has responsive styling and accessible focus', () => {
  assert.match(html, /id="shopmore-auth-branding"/);
  assert.match(html, /@media\\(max-width:520px\\)/);
  assert.match(html, /auth-brand-lockup:focus-visible/);
});
