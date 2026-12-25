const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');

test('seasonal Christmas announcement and Santa avatar decoration are absent while normal profile avatars remain', () => {
  assert.doesNotMatch(html, /shopmore-christmas-avatar-hats|sm-christmas-avatar-hat|sm-christmas-avatar-host/);
  assert.doesNotMatch(html, /Merry Christmas|Christmas Eve/i);
  assert.match(html, /id="header-profile-image" class="lux-profile-image"/);
  assert.match(html, /id="header-profile-placeholder" class="lux-profile-placeholder"/);
  assert.match(html, /id="profile-avatar-link" href="#\/account"/);
});

test('no seasonal avatar observer or automatic decoration timer remains', () => {
  assert.doesNotMatch(html, /new Date\(2026,11,31,0,0,0,0\)/);
  assert.doesNotMatch(html, /sm-christmas-avatar-host/);
  assert.doesNotMatch(html, /sm-christmas-avatar-hat/);
});
