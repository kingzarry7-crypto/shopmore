const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const styleStart = html.lastIndexOf('<style id="shopmore-account-details-final-compact-polish-v2">');
const styleEnd = html.indexOf('</style>', styleStart);
const styles = html.slice(styleStart, styleEnd);

test('Account Details keeps the complete identity, personal information, phone, security and danger sections', () => {
  const start = html.indexOf('<section class="panel account-panel" id="account-details"');
  const end = html.indexOf('</section></div></div></div>', start);
  const details = html.slice(start, end);
  assert.match(details, /account-detail-profile-card/);
  assert.match(details, /Approved Seller/);
  assert.match(details, /Personal Information/);
  assert.match(details, /Change phone number/);
  assert.match(details, /Send verification code/);
  assert.match(details, /Security/);
  assert.match(details, /Two-factor authentication/);
  assert.match(details, /Login activity/);
  assert.match(details, /Danger Zone/);
  assert.match(details, /account-delete-form/);
  assert.match(details, /pattern="DELETE"/);
});

test('Account Details uses compact white surfaces, plain icons and a white verification button', () => {
  assert.ok(styles.length > 0, 'final account-details stylesheet exists');
  assert.match(styles, /#account-details\.account-panel\{[^}]*padding:10px/);
  assert.match(styles, /#account-details \.account-detail-profile-card\{[^}]*padding:7px/);
  assert.match(styles, /#account-details \.account-detail-heading-icon\{[^}]*background:transparent!important/);
  assert.match(styles, /#account-details \.account-phone-send\{[^}]*background:#fff!important/);
  assert.match(styles, /#account-details \.account-detail-security\{[^}]*background:#edf9f1!important/);
  assert.match(styles, /#account-details \.account-danger-zone\{[^}]*padding:9px/);
});

test('profile photo is changed from the camera control without showing file type or upload instructions', () => {
  assert.match(html, /class="account-detail-camera" for="account-avatar-file"/);
  assert.match(html, /class="account-avatar-file-hidden" name="avatar" type="file"/);
  assert.match(html, /account-detail-avatar-legacy-actions\{display:none!important\}/);
  const accountDetails = html.slice(html.indexOf('<section class="panel account-panel" id="account-details"'), html.indexOf('</section></div></div></div>', html.indexOf('<section class="panel account-panel" id="account-details"')));
  assert.doesNotMatch(accountDetails, /JPG, PNG or WebP/);
  assert.doesNotMatch(accountDetails, /Maximum 5 MB/);
});

test('cover plus reveals Select photo and Remove cover picture options only from the menu', () => {
  assert.match(html, /data-cover-menu-toggle aria-label="Cover picture options" aria-expanded="false">\+/);
  assert.match(html, /id="account-cover-actions" hidden/);
  assert.match(html, /data-cover-select>Select photo<\/button>/);
  assert.match(html, /data-cover-remove [^>]*>Remove cover picture<\/button>/);
  assert.match(html, /coverMenuToggle\.onclick=function\(e\)[\s\S]*?coverMenu\.hidden=!coverMenu\.hidden/);
  assert.match(html, /if\(coverSelect\)coverSelect\.onclick=function\(\)[\s\S]*?coverMenu\.hidden=true[\s\S]*?coverInput\.click\(\)/);
  assert.match(html, /if\(coverRemove\)\{coverRemove\.hidden=!\(profile&&profile\.profile&&profile\.profile\.cover_url\)/);
  assert.match(html, /api\("\/api\/profile",\{cover_url:null\},"PATCH"\)/);
});

test('the account name, Approved Seller badge, ShopMore watermark and motto stay high contrast', () => {
  assert.match(styles, /sm-account-profile-copy h1\{color:#090f0c!important/);
  assert.match(styles, /sm-account-seller-badge\{background:#e1f7e8!important;color:#08743b!important/);
  assert.match(styles, /sm-account-profile:after\{color:#087447!important/);
  assert.match(styles, /sm-account-profile-copy p\{color:#078e4a!important/);
});
