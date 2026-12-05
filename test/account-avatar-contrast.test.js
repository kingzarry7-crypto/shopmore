const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

test('account avatar upload label and controls stay readable on the dark mobile profile panel', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  assert.match(html, /#app \.account-page \.account-avatar-editor \.account-avatar-controls>label\{color:#fff!important/);
  assert.match(html, /account-avatar-controls input\[type=file\]\{color:#f4f1e9!important;max-width:100%;min-width:0\}/);
  assert.match(html, /account-avatar-controls small,[\s\S]*?account-avatar-status\}\{color:#c8c1b5!important\}/);
  assert.match(html, /account-avatar-controls input\[type=file\]::file-selector-button\{color:#fff!important/);
  assert.match(html, /@media\(max-width:420px\)[\s\S]*?account-avatar-controls input\[type=file\]\{font-size:11px\}/);
});
