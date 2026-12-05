const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

test('Settings personal information opens the shared Profile details screen', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  assert.ok(html.includes('openPersonal.onclick=function(){navigateHash("#/account/details")}'));
  assert.ok(html.includes('function renderAccountSectionPage(section)'));
  assert.ok(html.includes('shopmore-profile-page'));
  assert.ok(html.includes('shopmore-profile-hero'));
});

test('Account details profile shows only actually linked social providers', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  assert.ok(html.includes('profileUser.identities||[]'));
  assert.ok(html.includes('providerRows=providers.length?'));
  assert.ok(html.includes('<strong>Connected</strong>'));
  assert.ok(html.includes('No linked social sign-in accounts are available'));
});

test('Account details extraction preserves nested sections such as account deletion', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  assert.ok(html.includes('function extractAccountSectionMarkup(markup,id)'));
  assert.ok(html.includes('var tags=/<\\/?section\\b[^>]*>/g;'));
  assert.ok(html.includes('if(/^<\\/section/i.test(tag[0]))depth--'));
  assert.ok(html.includes('account-danger-zone'));
});

test('Profile details layout remains responsive and retains working profile forms', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  assert.ok(html.includes('@media(max-width:520px){.shopmore-profile-page'));
  assert.ok(html.includes('id="account-details-form"'));
  assert.ok(html.includes('id="account-phone-form"'));
  assert.ok(html.includes('id="account-avatar-file"'));
});
