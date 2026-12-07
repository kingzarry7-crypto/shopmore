const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');

test('account profile name and seller status remain readable on the dark profile banner', () => {
  assert.ok(html.includes('sm-account-profile-copy h1{color:#fff!important'));
  assert.ok(html.includes('sm-account-seller-badge{font-size:14px;font-weight:850;color:#075b30'));
  assert.ok(html.includes('["verified","approved"].includes'));
  assert.ok(html.includes('Approved Seller'));
});

test('ShopMore decorative wordmark and account slogan have brighter high-contrast styling', () => {
  assert.ok(html.includes('sm-account-profile:after{color:#fff1b8;opacity:1;text-shadow'));
  assert.ok(html.includes('sm-account-profile-copy p{color:#fff4d6!important'));
});

test('cover picture control is a single plus button with a hidden select/remove menu', () => {
  assert.ok(html.includes('id="account-cover-menu-toggle"'));
  assert.ok(html.includes('aria-controls="account-cover-menu">+</button>'));
  assert.ok(html.includes('id="account-cover-menu" hidden'));
  assert.ok(html.includes('data-cover-action="select">Select picture'));
  assert.ok(html.includes('data-cover-action="remove" \'+(prof.cover_url?\'\':\'disabled\')+\'>Remove cover picture'));
  assert.ok(html.includes('coverMenuToggle.onclick'));
  assert.ok(html.includes('if(choice==="select")'));
});

test('removing a cover picture clears the profile URL and hides the banner image', () => {
  assert.ok(html.includes('api("/api/profile",{cover_url:""},"PATCH")'));
  assert.ok(html.includes('profile.profile.cover_url=saved.profile&&saved.profile.cover_url||""'));
  assert.ok(html.includes('cover.removeAttribute("src");cover.hidden=true'));
  assert.ok(html.includes('remove([profile.user.id+"/cover."'));
  assert.ok(html.includes('currentUrl.match(/\\/cover\\.(jpg|png|webp)(?:\\?v=\\d+)?$/i)'));
});
