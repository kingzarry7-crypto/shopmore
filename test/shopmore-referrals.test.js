const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');

const migration = read('supabase/migrations/20261207130000_shopmore_referral_admin_approval.sql');
const repairMigration = read('supabase/migrations/20261207202232_fix_shopmore_referral_verification_upsert_alias.sql');
const triggerStart = migration.indexOf('create or replace function private.process_shopmore_verified_referral()');
const reviewStart = migration.indexOf('create or replace function public.admin_review_customer_referral(');
const triggerSql = migration.slice(triggerStart, reviewStart);
const reviewSql = migration.slice(reviewStart);

test('email confirmation queues a referral for admin review and never creates its reward coupon', () => {
  assert.match(triggerSql, /after insert or update of confirmed_at on auth\.users/i);
  assert.match(triggerSql, /'pending'/);
  assert.match(triggerSql, /'awaiting_review'/);
  assert.match(triggerSql, /verification_submitted_at/);
  assert.ok(repairMigration.includes('insert into public.customer_referrals as existing('));
  assert.ok(repairMigration.includes('on conflict (referred_user_id) do update'));
  assert.ok(repairMigration.includes('existing.status'));
  assert.doesNotMatch(triggerSql, /insert into public\.discount_codes/i);
  assert.doesNotMatch(triggerSql, /reward_coupon_code\s*=/i);
  assert.ok(migration.includes('u.confirmed_at is not null'));
  assert.ok(migration.includes("and r.status = 'pending'"));
  assert.ok(migration.includes('and r.reward_coupon_id is null'));
});

test('only an admin approval creates one restricted 10% coupon for each referral account in a locked transaction', () => {
  assert.match(reviewSql, /p\.id = p_admin_id and p\.role = 'admin'/);
  assert.match(reviewSql, /where id = p_referral_id\s+for update/i);
  assert.match(reviewSql, /v_referral\.status <> 'awaiting_review'/);
  assert.match(reviewSql, /'percentage', 10/i);
  assert.match(reviewSql, /max_redemptions, per_user_limit, starts_at, ends_at/i);
  assert.match(reviewSql, /1, 1, now\(\), now\(\) \+ interval '30 days'/i);
  assert.match(reviewSql, /restricted_user_id\s*\) values[\s\S]*?v_referral\.referrer_id/i);
  assert.match(reviewSql, /reward_coupon_id = v_coupon_id/);
  assert.match(reviewSql, /v_friend_coupon_code := 'WELCOME'/);
  assert.match(reviewSql, /true, p_admin_id, v_referral\.referred_user_id/);
  assert.match(reviewSql, /referred_coupon_id = v_friend_coupon_id/);
  assert.match(reviewSql, /referred_coupon_code', v_friend_coupon_code/);
  assert.match(reviewSql, /already_processed/);
  assert.match(reviewSql, /insert into public\.customer_referral_review_events/i);
  assert.match(reviewSql, /revoke all on function public\.admin_review_customer_referral/i);
  assert.match(reviewSql, /to service_role/i);
});

test('referral review table is private and final statuses cannot be changed into a second reward', () => {
  assert.match(migration, /create table if not exists public\.customer_referral_review_events/i);
  assert.match(migration, /alter table public\.customer_referral_review_events enable row level security/i);
  assert.match(migration, /revoke all on public\.customer_referral_review_events from public, anon, authenticated, service_role/i);
  assert.match(migration, /v_referral\.status in \('rewarded', 'rejected'\)/i);
  assert.match(migration, /This referral has already received a final decision/i);
});

test('signup attribution remains connected and referral pages reflect admin approval', () => {
  const html = read('index.html');
  const admin = read('admin.html');
  const server = read('server.js');
  const css = read('assets/premium.css');
  const referralsApi = read('api/referrals.js');
  const adminApi = read('api/admin/referrals.js');
  assert.match(html, /shopmore_referral_code:getShopMoreReferralCode\(\)/);
  assert.match(html, /async function showReferralWelcome\(\)/);
  assert.match(html, /admin approves the referral/i);
  assert.match(html, /class="sm-referral-hero"/);
  assert.match(html, /class="sm-referral-social-grid"/);
  assert.ok(html.includes('href="#/account/referrals/'));
  assert.ok(html.includes('encodeURIComponent(item.id)'));
  assert.match(html, /function referralDetailsPage\(referralId\)/);
  assert.match(html, /route:"referral-detail"/);
  assert.match(html, /referralDetailsPage\(route\.referralId\)/);
  assert.match(html, /data-referral-more/);
  assert.match(html, /Waiting for your friend's account confirmation/);
  assert.match(referralsApi, /verificationSubmittedAt/);
  assert.match(referralsApi, /verification_rejected/);
  assert.match(adminApi, /requireAdmin\(req, res\)/);
  assert.match(adminApi, /rpc\/admin_review_customer_referral/);
  assert.match(adminApi, /Your ShopMore referral reward is ready/);
  assert.match(admin, /data-tab="referrals"/);
  assert.match(admin, /referralVerificationView/);
  assert.match(admin, /loadReferralVerifications/);
  assert.match(server, /'\/api\/admin\/referrals': '\.\/api\/admin\/referrals\.js'/);
  assert.match(css, /@keyframes smReferralRateShake/);
  assert.match(css, /@keyframes smReferralTrophyShake/);
  assert.match(css, /@keyframes smReferralGiftPulse/);
  assert.match(css, /prefers-reduced-motion:reduce/);
});


test('admin referral queue separates customer email confirmation from actionable approvals', () => {
  const admin = read('admin.html');
  assert.match(admin, /Referral approvals/);
  assert.match(admin, /id="referral-awaiting-confirmation"/);
  assert.match(admin, /id="referral-awaiting-approval"/);
  assert.match(admin, /Waiting for customer email confirmation/);
  assert.match(admin, /Ready for admin approval/);
  assert.match(admin, /data-referral-decision="approve"/);
  assert.match(admin, /status==='awaiting_review'/);
});
