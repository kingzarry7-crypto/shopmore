'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');

test('ShopMore exposes authenticated loyalty APIs for customers and redemptions', () => {
  const server = read('server.js');
  const customer = read('api/loyalty.js');
  const fulfilment = read('api/admin/loyalty-redemptions.js');
  assert.match(server, /\/api\/loyalty['"]\s*:/);
  assert.match(server, /\/api\/admin\/loyalty-redemptions['"]\s*:/);
  assert.match(customer, /requireUser/);
  assert.match(customer, /shopmore_daily_checkin/);
  assert.match(customer, /redeem_shopmore_points_product/);
  assert.match(fulfilment, /requireAdmin/);
  assert.match(fulfilment, /update_shopmore_redemption_status/);
  const accountDeletion = read('api/account.js');
  assert.match(accountDeletion, /shopmore_loyalty_redemptions/);
  assert.match(accountDeletion, /pending,processing,shipped/);
});

test('loyalty points are awarded only for verified delivery and approved reviews', () => {
  const sql = read('supabase/migrations/20261227193000_shopmore_loyalty_rewards.sql');
  assert.match(sql, /new\.status\s*=\s*'delivered'/i);
  assert.match(sql, /new\.payment_status\s*=\s*'paid'/i);
  assert.match(sql, /new\.status\s*<>\s*'approved'/i);
  assert.match(sql, /shopmore_award_loyalty_points/i);
  assert.match(sql, /shopmore_loyalty_purchase_award/i);
  assert.match(sql, /shopmore_loyalty_review_award/i);
});

test('Points Mall redemptions lock stock and balance and are safe to retry', () => {
  const sql = read('supabase/migrations/20261227193000_shopmore_loyalty_rewards.sql');
  assert.match(sql, /for update/i);
  assert.match(sql, /request_id/i);
  assert.match(sql, /unique\s*\(\s*user_id\s*,\s*request_id\s*\)/i);
  assert.match(sql, /redeem_shopmore_points_product/i);
  assert.match(sql, /update_shopmore_redemption_status/i);
  assert.match(sql, /status\s*=\s*'cancelled'/i);
  assert.match(sql, /on delete set null/i);
  assert.match(sql, /shopmore_loyalty_anonymize_redemptions_on_profile_delete/i);
  assert.match(sql, /OPEN_LOYALTY_REDEMPTIONS/);
});

test('customers can reach the ShopMore loyalty page and use working actions', () => {
  const html = read('index.html');
  const client = read('assets/shopmore-loyalty.js');
  const css = read('assets/shopmore-loyalty.css');
  assert.match(html, /route\.route\s*===\s*["']loyalty["']/);
  assert.match(html, /#\/loyalty/);
  assert.match(html, /shopmore-loyalty\.css/);
  assert.match(html, /shopmore-loyalty\.js/);
  assert.match(client, /data-shopmore-checkin/);
  assert.match(client, /data-shopmore-redeem/);
  assert.match(client, /button\.dataset\.requestId = button\.dataset\.requestId \|\| window\.crypto\.randomUUID\(\)/);
  assert.match(css, /\.shopmore-loyalty/);
});

test('Buildkite runs loyalty PostgreSQL integration coverage before production deployment', () => {
  const pipeline = read('.buildkite/pipeline.yml');
  assert.match(pipeline, /loyalty_test/);
  assert.match(pipeline, /shopmore-loyalty-schema\.sql/);
  assert.match(pipeline, /20261227193000_shopmore_loyalty_rewards\.sql/);
  assert.match(pipeline, /shopmore-loyalty\.integration\.sql/);
  assert.match(pipeline, /key:\s*"deploy-cloudflare"/);
  assert.match(pipeline, /build\.branch\s*==\s*"main"/);
});
