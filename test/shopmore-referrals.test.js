const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

test('ShopMore rewards only a verified referral and binds the coupon to the referrer', () => {
  const sql = fs.readFileSync(path.join(__dirname, '..', 'supabase', 'migrations', '20261201143933_shopmore_verified_referrals.sql'), 'utf8');
  assert.match(sql, /after insert or update of confirmed_at on auth\.users/i);
  assert.match(sql, /if\s+new\.confirmed_at\s+is\s+null\s+then[\s\S]*?return\s+new/i);
  assert.match(sql, /unique references auth\.users\(id\)/i);
  assert.match(sql, /restricted_user_id is not null and v_coupon/i);
  assert.match(sql, /'percentage',\s*10/i);
  assert.match(sql, /interval '30 days'/i);
  const lockSql = fs.readFileSync(path.join(__dirname, '..', 'supabase', 'migrations', '20261201144238_lock_shopmore_referral_codes.sql'), 'utf8');
  assert.match(lockSql, /new\.referral_code is distinct from old\.referral_code/i);
  const progressSql = fs.readFileSync(path.join(__dirname, '..', 'supabase', 'migrations', '20261201150000_shopmore_referral_progress.sql'), 'utf8');
  assert.match(progressSql, /status in \('pending', 'rewarded'\)/i);
  assert.match(progressSql, /new\.confirmed_at is null[\s\S]*?values \([\s\S]*?'pending'/i);
  assert.match(progressSql, /create trigger zz_auth_users_shopmore_referral/i);
});

test('signup forms carry referral attribution and show the welcome sharing modal after success', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  assert.match(html, /shopmore_referral_code:getShopMoreReferralCode\(\)/);
  assert.match(html, /async function showReferralWelcome\(\)/);
  assert.match(html, /Earn 10% off your next order/);
  assert.match(html, /data-account-share-referral/);
  assert.match(html, /data-copy-referral-coupon/);
  assert.match(html, /Waiting for account verification/);
  assert.match(html, /data-copy-referral-link/);
  assert.match(html, /Referral progress/);
});


test('shared referral links open the signup form for new visitors and keep referral attribution', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  assert.match(html, /new URLSearchParams\(location\.search\|\|""\)/);
  assert.match(html, /referralParams\.has\("ref"\)&&getShopMoreReferralCode\(\)/);
  assert.match(html, /if\(!result\.data\.session\)\{authMode="signup";authMethod="email";requestAnimationFrame\(function\(\)\{loginModal\(\)\}\)\}/);
  assert.match(html, /shopmore_referral_code:getShopMoreReferralCode\(\)/);
  const referralsApi = fs.readFileSync(path.join(__dirname, '..', 'api', 'referrals.js'), 'utf8');
  assert.match(referralsApi, /referralUrl: 'https:\/\/shopmore\.best\/\?ref='/);
});
