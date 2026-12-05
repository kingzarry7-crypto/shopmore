const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

test('Settings personal information opens the shared Profile details screen', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  assert.match(html, /openPersonal\.onclick=function\(\)\{navigateHash\("#\/account\/details"\)\}/);
  assert.match(html, /function renderAccountSectionPage\(section\)/);
  assert.match(html, /shopmore-profile-page/);
  assert.match(html, /shopmore-profile-hero/);
});

test('Account details profile shows only actually linked social providers', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  assert.match(html, /profileUser\.identities\|\|\[\]/);
  assert.match(html, /providerRows=providers\.length\?/);
  assert.match(html, /<strong>Connected<\/strong>/);
  assert.match(html, /No linked social sign-in accounts are available/);
});

test('Account details extraction preserves nested sections such as account deletion', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  assert.match(html, /function extractAccountSectionMarkup\(markup,id\)/);
  assert.match(html, /var tags=\/<\\/?section\\b\[\^\]\*\/>\/g/);
  assert.match(html, /account-danger-zone/);
});

test('Profile details layout remains responsive and retains working profile forms', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  assert.match(html, /@media\(max-width:520px\)\{\.shopmore-profile-page/);
  assert.match(html, /id="account-details-form"/);
  assert.match(html, /id="account-phone-form"/);
  assert.match(html, /id="account-avatar-file"/);
});
