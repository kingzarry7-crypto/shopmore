const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');

test('account dashboard safely normalizes optional API collections before rendering', () => {
  assert.match(html, /os=Array\.isArray\(results\[0\]&&results\[0\]\.orders\)\?results\[0\]\.orders:\[\]/);
  assert.match(html, /addresses=Array\.isArray\(results\[1\]&&results\[1\]\.addresses\)\?results\[1\]\.addresses:\[\]/);
  assert.match(html, /messages=Array\.isArray\(results\[2\]&&results\[2\]\.messages\)\?results\[2\]\.messages:\[\]/);
  assert.match(html, /referralItems=Array\.isArray\(referral\.referrals\)\?referral\.referrals:\[\]/);
  assert.match(html, /supplierApplication=supplierData\.application&&typeof supplierData\.application==="object"\?supplierData\.application:null/);
});

test('profile avatar still navigates to the account dashboard route', () => {
  assert.match(html, /id="profile-avatar-link" href="#\/account"/);
  assert.match(html, /route\.route==="account"\?account\(\)/);
});
