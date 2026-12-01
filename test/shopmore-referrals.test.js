const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

test('ShopMore rewards only a verified referral and binds the coupon to the referrer', () => {
  const sql = fs.readFileSync(path.join(__dirname, '..', 'supabase', 'migrations', '20261201143933_shopmore_verified_referrals.sql'), 'utf8');
  assert.match(sql, /after insert or update of confirmed_at on auth\.users/i);
  assert.match(sql, /if new\.confirmed_at is null then return new/i);
  assert.match(sql, /unique references auth\.users\(id\)/i);
  assert.match(sql, /v_coupon\\.restricted_user_id is not null and v_coupon\\.restricted_user_id <> p_user_id/i);
  assert.match(sql, /'percentage',\s*10/i);
  assert.match(sql, /interval '30 days'/i);
});

test('signup forms carry referral attribution and show the welcome sharing modal after success', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  assert.match(html, /shopmore_referral_code:getShopMoreReferralCode\(\)/);
  assert.match(html, /async function showReferralWelcome\(\)/);
  assert.match(html, /Earn 10% off your next order/);
  assert.match(html, /data-account-share-referral/);
  assert.match(html, /data-copy-referral-coupon/);
});
