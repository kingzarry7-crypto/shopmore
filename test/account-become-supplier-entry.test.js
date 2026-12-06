const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

test('customer account exposes a direct supplier application entry', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  assert.match(html, /href="\/supplier-application"><span class="account-nav-icon" aria-hidden="true">🏪<\/span><span>Become a supplier<\/span><\/a>/);
  assert.match(html, /Want to sell on ShopMore\?[\s\S]*?href="\/supplier-application">Become a supplier<\/a>/);
});

test('supplier application entry uses the standalone clean route', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  assert.match(html, /href="\/supplier-application"/);
  assert.doesNotMatch(html, /href="#\/supplier-application"/);
});
