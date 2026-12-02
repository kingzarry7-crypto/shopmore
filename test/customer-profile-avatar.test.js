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

test('storefront header shows the signed-in customer avatar beside the cart', () => {
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  assert.match(html, /id="profile-avatar-link" href="#\/account"/);
  assert.match(html, /id="header-profile-image" class="lux-profile-image"/);
  assert.match(html, /profile&&profile\.profile&&profile\.profile\.avatar_url/);
  assert.match(html, /function updateHeader\(\)[\s\S]*?header-profile-image[\s\S]*?header-profile-placeholder/);
  assert.match(html, /Profile picture saved\.\"\;updateHeader\(\)/);
});

test('header avatar stays compact beside the cart on phones and desktops', () => {
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  assert.match(html, /shopmore-header-profile-avatar-v1/);
  assert.match(html, /@media\(min-width:768px\)[\s\S]*?lux-search\{grid-column:5/);
  assert.match(html, /@media\(max-width:767px\)[\s\S]*?lux-profile-link\{grid-column:4/);
  assert.match(html, /\.lux-profile-image\[hidden\]/);
});

test('header uses one profile photo control instead of a duplicate account icon', () => {
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  assert.match(html, /shopmore-single-header-profile-control-v1/);
  assert.match(html, /\.lux-actions #account-link\{display:none!important\}/);
  assert.match(html, /id="profile-avatar-link" href="#\/account"/);
  assert.match(html, /\.lux-profile-link \.lux-profile-image\[hidden\],#app \.lux-profile-link \.lux-profile-placeholder\[hidden\]\{display:none!important\}/);
});

test('uploaded header photo hides the fallback person icon despite later display rules', () => {
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  assert.match(html, /shopmore-header-avatar-hide-fallback-v2/);
  assert.match(html, /#app \.lux-profile-link \.lux-profile-image\[hidden\],[\s\S]*?#app \.lux-profile-link \.lux-profile-placeholder\[hidden\]\{display:none!important\}/);
});

test('uploaded profile photo removes the fallback SVG from the DOM', () => {
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  assert.match(html, /function ensureHeaderProfileFallback\(avatar\)/);
  assert.match(html, /if\(avatarUrl&&fallback\)\{fallback\.remove\(\);fallback=null\}/);
  assert.match(html, /avatar\.onerror=function\(\)\{avatar\.hidden=true;var icon=ensureHeaderProfileFallback\(avatar\)/);
  assert.match(html, /if\(!avatarUrl&&avatar\)\{fallback=ensureHeaderProfileFallback\(avatar\)/);
});

test('account overview uses concise customer-friendly copy and compact spacing', () => {
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  assert.match(html, /id="account-section-empty"><h2>Account overview<\/h2><p class="muted">Your orders, messages, saved items and personal details—all in one place\. Choose a section above to get started\.<\/p><\/div>/);
  assert.match(html, /shopmore-account-overview-polish-v1/);
  assert.match(html, /#app #account-section-empty h2\{margin:0 0 7px!important/);
  assert.match(html, /#app #account-section-empty p\{margin:0!important/);
});

test('account overview panel uses compact mobile padding', () => {
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  assert.match(html, /@media\(max-width:767px\)\{#app #account-section-empty\{padding:12px!important\}/);
});

test("account details include an explicit, typed-confirmation account deletion flow", () => {
  const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
  assert.match(html, /id="account-delete-form"/);
  assert.match(html, /name="confirmation"[^>]*pattern="DELETE"/);
  assert.match(html, /api\("\/api\/account",\{confirmation:"DELETE"\},"DELETE"\)/);
  assert.match(html, /Permanently delete my account/);
});

test('customers can remove their profile picture and restore the default avatar', () => {
 const html=fs.readFileSync(path.join(root,'index.html'),'utf8');
 const api=fs.readFileSync(path.join(root,'api/profile.js'),'utf8');
 assert.match(html,/id="account-avatar-delete"[^>]*>Remove profile picture/);
 assert.match(html,/api\("\/api\/profile",\{avatar_url:null\},"PATCH"\)/);
 assert.match(html,/sb\.storage\.from\("profile-avatars"\)\.remove\(\[objectPath\]\)/);
 assert.match(html,/deleteAvatarButton\.hidden=true/);
 assert.match(api,/body\.avatar_url===null/);
 assert.match(api,/updates\.avatar_url=''/);
 assert.doesNotMatch(api,/updates\.avatar_url=null/);
});
