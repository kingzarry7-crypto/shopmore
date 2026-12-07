const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');

test('login and sign-up show the existing ShopMore emblem and wordmark', () => {
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  assert.ok(html.includes('auth-brand-lockup'));
  assert.ok(html.includes('/assets/shopmore-owner-logo.jpg?v=auth-modal-brand-1'));
  assert.ok(html.includes('alt="ShopMore emblem"'));
  assert.ok(html.includes('<span>SHOP MORE</span></a><h2>'));
});

test('auth branding keeps responsive sizing and visible keyboard focus', () => {
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  assert.ok(html.includes('id="shopmore-auth-branding"'));
  assert.ok(html.includes('auth-brand-lockup:focus-visible'));
  assert.ok(html.includes('@media(max-width:520px)'));
  assert.ok(html.includes('width:76px;height:76px'));
  assert.ok(html.includes('width:66px;height:66px'));
});
