const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');

test('customer account offers a validated profile photo upload and preview', () => {
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  assert.match(html, /id="account-avatar-file"[^>]*accept="image\/jpeg,image\/png,image\/webp"/);
  assert.match(html, /id="account-avatar-preview"/);
  assert.match(html, /file\.size>5\*1024\*1024/);
  assert.match(html, /sb\.storage\.from\("profile-avatars"\)\.upload/);
  assert.match(html, /api\("\/api\/profile",\{avatar_url:publicUrl\},"PATCH"\)/);
});

test('profile photo storage is restricted to the authenticated customer folder', () => {
  const migration = fs.readFileSync(path.join(root, 'supabase/migrations/202612010001_customer_profile_avatars.sql'), 'utf8');
  assert.match(migration, /profile-avatars/);
  assert.match(migration, /storage\.foldername\(name\)\)\[1\]=auth\.uid\(\)::text/);
  assert.match(migration, /for select to anon,authenticated/);
  assert.match(migration, /for insert to authenticated/);
  assert.match(migration, /for update to authenticated/);
  assert.match(migration, /for delete to authenticated/);
});

test('profile API accepts only a profile photo URL in the signed-in user folder', () => {
  const api = fs.readFileSync(path.join(root, 'api/profile.js'), 'utf8');
  assert.match(api, /profile-avatars/);
  assert.match(api, /session\.user\.id/);
  assert.match(api, /Invalid profile photo URL/);
  assert.match(api, /updates\.avatar_url=avatarUrl/);
});

test('profile photo editor shows only the active avatar and keeps upload text readable', () => {
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  assert.match(html, /\.account-avatar-preview\[hidden\],\.account-avatar-placeholder\[hidden\]\{display:none!important\}/);
  assert.match(html, /\.account-avatar-editor\{[^}]*background:#f8f7f3/);
  assert.match(html, /\.account-avatar-controls label\{color:#181818/);
  assert.match(html, /\.account-avatar-controls #account-avatar-status:empty\{display:none\}/);
  assert.match(html, /::file-selector-button\{[^}]*background:#fff;color:#191919/);
});
