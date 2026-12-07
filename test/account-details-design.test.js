const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const detailStart = html.indexOf('<section class="panel account-panel" id="account-details"');
const detailEnd = html.indexOf('function accountSectionPage(section)', detailStart);
const details = html.slice(detailStart, detailEnd);
const styles = html.slice(html.indexOf('id="shopmore-account-details-compact-refinement-v1"'));

test('Account Details keeps the profile photo control camera-only', () => {
  assert.match(details, /class="account-detail-camera"[^>]*for="account-avatar-file"/);
  assert.match(details, /id="account-avatar-file"[^>]*type="file"/);
  assert.match(details, /account-avatar-file-hidden/);
  assert.doesNotMatch(details, /JPG, PNG or WebP/);
  assert.doesNotMatch(details, /Change photo/);
  assert.ok(styles.includes('.account-detail-avatar-legacy-actions{display:none!important}'));
  assert.match(details, /account-detail-avatar-legacy-actions\\{display:none!important/);
});

test('Account Details shows the customer identity and approved seller status', () => {
  assert.match(details, /account-detail-profile-card/);
  assert.match(details, /<h2>'\+esc\(fullName\|\|firstName\)\+'<\/h2>/);
  assert.match(details, /Approved Seller/);
  assert.match(details, /account-detail-motto/);
  assert.match(styles, /sm-account-profile-copy h1\{color:#111827!important/);
  assert.match(styles, /sm-account-profile:after[^}]*color:#0f6e56/);
  assert.match(styles, /sm-account-profile-copy p\{color:#26834d!important/);
});

test('Personal information, phone change, security and danger zone sections remain present', () => {
  for (const label of [
    'Personal Information',
    'Change phone number',
    'Send verification code',
    'Verify and save phone number',
    'Security',
    'Change password',
    'Two-factor authentication',
    'Login activity',
    'Danger Zone',
    'Delete your ShopMore account',
    'Permanently delete my account'
  ]) assert.ok(details.includes(label), 'Missing Account Details item: ' + label);
  assert.match(details, /id="account-delete-confirmation"/);
  assert.match(details, /data-settings-reset/);
  assert.match(details, /data-account-security-info="two-factor"/);
  assert.match(details, /data-account-security-info="login-activity"/);
});

test('Account Details uses compact white panels, plain icons, green security and a white verification button', () => {
  assert.match(styles, /#account-details\.account-panel[^}]*background:#fff!important/);
  assert.match(styles, /account-detail-security \.account-detail-heading-icon\{color:#198754/);
  assert.match(styles, /account-phone-send\{[^}]*background:#fff!important/);
  assert.match(styles, /account-detail-camera\{[^}]*background:#fff/);
  assert.match(styles, /account-danger-zone\{[^}]*background:#fff8f8/);
  assert.match(styles, /account-danger-content/);
});

test('Cover picture changes are available only through the plus menu', () => {
  const account = html.slice(html.indexOf('return \'<div class="container page account-page"'), html.indexOf('function accountSectionPage(section)'));
  assert.match(account, /data-cover-menu-toggle[^>]*>\+</);
  assert.match(account, /id="account-cover-actions" hidden/);
  assert.match(account, /data-cover-select>Select cover picture/);
  assert.match(account, /data-cover-remove[^>]*>Remove cover picture/);
  assert.match(html, /coverInput\.click\(\)/);
  assert.ok(html.includes('api("/api/profile",{cover_url:null},"PATCH")'));
  assert.match(html, /Account cover picture removed/);
  assert.doesNotMatch(account, /Change cover photo/);
});
