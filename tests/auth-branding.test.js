const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');

test('login and sign-up share visible ShopMore logo and wordmark', () => {
  assert.ok(html.includes('r.innerHTML=\'<div class="modal auth-modal"><a class="auth-brand-lockup"'));
  assert.ok(html.includes('src="/assets/shop-more-logo.svg" alt="ShopMore logo"'));
  assert.ok(html.includes('<span>SHOP MORE</span></a><h2>'));
});

test('authentication branding has responsive styling and accessible focus', () => {
  assert.ok(html.includes('id="shopmore-auth-branding"'));
  assert.ok(html.includes('@media(max-width:520px)'));
  assert.ok(html.includes('auth-brand-lockup:focus-visible'));
});
