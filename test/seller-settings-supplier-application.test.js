const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

test('seller account settings opens supplier application in management mode', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'seller-settings.html'), 'utf8');
  assert.ok(html.includes('href="/supplier-application.html?manage=1"'));
});

test('approved suppliers can view application details without dashboard redirect in management mode', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'supplier-application.html'), 'utf8');
  assert.match(html, /get\('manage'\)!=='1'/);
  assert.match(html, /renderStatus\(\)/);
});
