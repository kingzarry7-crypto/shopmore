const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

test('customer account exposes a direct supplier application entry in Quick Actions', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  assert.match(html, /href="\\/supplier-application"><i class="sm-qa-icon qa-supplier">🏪<\\/i><strong>Become a supplier<\\/strong><span>Sell on ShopMore<\\/span>/);
});

test('supplier application entry uses the standalone clean route', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  assert.match(html, /href="\\/supplier-application"/);
  assert.doesNotMatch(html, /href="#\\/supplier-application"/);
});
