const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');

test('seasonal Santa hats decorate profile photos and avatar fallbacks throughout the storefront', () => {
  assert.match(html, /shopmore-christmas-avatar-hats/);
  assert.match(html, /img\[src\*="\/profile-avatars\/"\]/);
  assert.match(html, /#header-profile-placeholder/);
  assert.match(html, /#account-avatar-placeholder/);
  assert.match(html, /\.product-review-avatar-fallback/);
  assert.match(html, /\.sm-christmas-avatar-hat/);
  assert.match(html, /\.sm-christmas-avatar-host\{position:relative!important/);
  assert.doesNotMatch(html, /#app \.sm-christmas-avatar-(?:host|hat)/);
  assert.match(html, /pointer-events:none/);
});

test('Christmas avatar hats automatically disappear on December 31, 2026', () => {
  assert.match(html, /new Date\(2026,11,31,0,0,0,0\)/);
  assert.match(html, /if\(!active\(\)\)\{removeAll\(\);return\}/);
  assert.match(html, /setTimeout\(function\(\)\{observer\.disconnect\(\);removeAll\(\)\},delay\)/);
});

test('Santa hats have a visible red crown and attach to an avatar wrapper, not an img element', () => {
  assert.match(html, /background:linear-gradient\(to bottom,#e53935 0 68%,#fff 69% 88%/);
  assert.match(html, /var wrapper=node\.closest\('\.lux-profile-link,\.account-detail-avatar-wrap,\.product-review-avatar'\)/);
  assert.match(html, /node\.matches\('img'\)\?node\.parentElement:node/);
});

test('the signed-in header profile photo is decorated even when its URL is not in the profile-avatars bucket', () => {
  assert.match(html, /#header-profile-image,#header-profile-placeholder/);
});
