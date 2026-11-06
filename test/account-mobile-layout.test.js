const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const css = fs.readFileSync(path.join(__dirname, '../assets/premium.css'), 'utf8');

test('account dashboard becomes a single full-width column on mobile', () => {
  assert.match(css, /\.account-page \.account-dashboard\s*\{[^}]*grid-template-columns:minmax\(0,1fr\)!important/);
  assert.match(css, /\.account-page \.account-content\s*\{[^}]*grid-template-columns:minmax\(0,1fr\)!important/);
  assert.match(css, /\.account-page \.account-panel\s*\{[^}]*padding:14px!important/);
});

test('account cards, address grid, and inbox content cannot force horizontal overflow', () => {
  assert.match(css, /\.account-page \.saved-addresses\s*\{[^}]*grid-template-columns:minmax\(0,1fr\)!important/);
  assert.match(css, /\.account-page \.inbox-message-open\s*\{[^}]*width:100%!important/);
  assert.match(css, /\.account-page \.account-nav\s*\{[^}]*min-width:0!important/);
});

test('mobile bottom navigation fits the viewport in four equal columns', () => {
  assert.match(css, /\.lux-mobile-nav\s*\{[^}]*max-width:100vw!important/);
  assert.match(css, /grid-template-columns:repeat\(4,minmax\(0,1fr\)\)!important/);
});
