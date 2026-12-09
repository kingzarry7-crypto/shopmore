const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

test('settings personal information opens the dedicated account details page', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  assert.match(html, /data-open-personal-info/);
  assert.match(html, /personalInfo\.onclick=function\(\)\{navigateHash\("#\/account\/details"\)\}/);
  assert.match(html, /details:\["account-details","Account details"\]/);
  assert.match(html, /function renderAccountSectionPage\(section\)/);
});

test('settings Share ShopMore opens the same Share and Earn referral section', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  assert.match(html, /share\.onclick=function\(\)\{navigateHash\("#\/account\/referrals"\)\}/);
  assert.match(html, /referrals:\["shopmore-referrals","Invite friends & earn"\]/);
  assert.match(html, /data-account-share-referral/);
  assert.match(html, /function shareShopMoreReferral\(\)/);
});

test('customer Invite friends links always use the referral route, never the product-check route', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  assert.match(html, /href="#\\/account\\/referrals"/);
  assert.match(html, /querySelectorAll\\('a\\[href\\^="#\\/account\\/referrals"\\]'\\)/);
  assert.match(html, /if\\(location\\.hash===target\\)render\\(true\\);else navigateHash\\(target\\)/);
  assert.match(html, /clean\\[0\\]==="account"[\\s\\S]*?route:"account-section",section:clean\\[1\\]/);
  assert.doesNotMatch(html, /href="#\\/account\\/referrals"[^>]*href="#\\/product-check"/);
});
