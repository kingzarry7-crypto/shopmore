const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');

test('storefront does not inject the retired Christmas avatar-hat overlay', () => {
  assert.doesNotMatch(html, /shopmore-christmas-avatar-hats/);
  assert.doesNotMatch(html, /sm-christmas-avatar-(?:host|hat)/);
  assert.doesNotMatch(html, /#header-profile-placeholder/);
  assert.doesNotMatch(html, /#account-avatar-placeholder/);
  assert.doesNotMatch(html, /\.product-review-avatar-fallback/);
});
