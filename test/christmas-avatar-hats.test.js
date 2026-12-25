const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');

test('seasonal Christmas announcement and Santa avatar decoration are absent while normal profile avatars remain', () => {
  assert.doesNotMatch(html, /shopmore-christmas-avatar-hats|sm-christmas-avatar-hat|sm-christmas-avatar-host/);
  assert.doesNotMatch(html, /Merry Christmas|Christmas Eve/i);
  // Header markup is assembled inside a JavaScript template/string, so quotes
  // may be escaped in the source. Assert the stable IDs independently.
  assert.match(html, /header-profile-image/);
  assert.match(html, /header-profile-placeholder/);
  assert.match(html, /profile-avatar-link/);
});

test('no seasonal avatar observer or automatic decoration timer remains', () => {
  assert.doesNotMatch(html, /new Date\\(2026,11,31,0,0,0,0\\)/);
  assert.doesNotMatch(html, /sm-christmas-avatar-host/);
  assert.doesNotMatch(html, /sm-christmas-avatar-hat/);
});
