const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');

test('account profile name and seller status remain readable on the dark profile banner', () => {
  assert.match(html, /sm-account-profile-copy h1\\{color:#fff!important/);
  assert.match(html, /sm-account-seller-badge[^}]*color:#075b30/);
  assert.match(html, /\["verified","approved"\]\.includes/);
  assert.match(html, /Approved Seller/);
});

test('ShopMore decorative wordmark and account slogan have brighter high-contrast styling', () => {
  assert.match(html, /sm-account-profile:after\\{color:#fff1b8;opacity:1;text-shadow/);
  assert.match(html, /sm-account-profile-copy p\\{color:#fff4d6!important/);
});

test('cover picture control is a single plus button with a hidden select/remove menu', () => {
  assert.match(html, /id="account-cover-menu-toggle"[^>]*>\+</);
  assert.match(html, /id="account-cover-menu" hidden/);
  assert.match(html, /data-cover-action="select">Select picture/);
  assert.match(html, /data-cover-action="remove"[^>]*>Remove cover picture/);
  assert.match(html, /coverMenuToggle\\.onclick/);
  assert.match(html, /if\\(choice==="select"\\)/);
});

test('removing a cover picture clears the profile URL and hides the banner image', () => {
  assert.match(html, /api\\("\\/api\\/profile",\\{cover_url:""\\},"PATCH"\\)/);
  assert.match(html, /profile\\.profile\\.cover_url=saved\\.profile&&saved\\.profile\\.cover_url\\|\\|""/);
  assert.match(html, /cover\\.removeAttribute\\("src"\\);cover\\.hidden=true/);
  assert.match(html, /remove\\(\\[profile\\.user\\.id\\+"\\/cover\\."/);
  assert.match(html, /currentUrl\\.match\\(\\/\\\\\\/cover\\\\\\./);
});
