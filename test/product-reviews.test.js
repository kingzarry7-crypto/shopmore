const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');

test('reviews API only publishes approved reviews and requires a delivered customer purchase to submit', () => {
  const api = read('api/reviews.js');
  assert.match(api, /status=eq\.approved/);
  assert.match(api, /requireUser\\(req,\\s*res\\)/);
  assert.match(api, /order_items/);
  assert.match(api, /delivery_status=eq\\.delivered/);
  assert.match(api, /payment_status/);
  assert.match(api, /rating/);
  assert.match(api, /review_already_exists|already reviewed/i);
});

test('review moderation is restricted to admins and only changes review moderation status', () => {
  const api = read('api/admin/reviews.js');
  assert.match(api, /requireAdmin\\(req,\\s*res\\)/);
  assert.match(api, /approved/);
  assert.match(api, /rejected/);
  assert.match(api, /pending/);
  assert.match(api, /method\\s*===\\s*'PATCH'/);
});

test('review database migration enforces one review per buyer and product and maintains approved aggregate ratings', () => {
  const sql = read('supabase/migrations/20261103230000_product_reviews.sql');
  assert.match(sql, /create table if not exists public\.product_reviews/i);
  assert.match(sql, /unique\s*\(product_id,\s*user_id\)/i);
  assert.match(sql, /verified_purchase/i);
  assert.match(sql, /status.*pending/i);
  assert.match(sql, /security definer/i);
  assert.match(sql, /avg\(rating\)/i);
  assert.match(sql, /count\(\*\)/i);
  assert.match(sql, /enable row level security/i);
});

test('storefront shows star summaries and a verified-purchase review form on product pages', () => {
  const html = read('index.html');
  assert.match(html, /data-review-form/);
  assert.match(html, /data-review-rating/);
  assert.match(html, /Verified purchase/);
  assert.match(html, /loadProductReviews/);
  assert.match(html, /fetch\\(\\"\\/api\\/reviews\\"/);
  assert.match(html, /★/);
});

test('server and Cloudflare route product review endpoints', () => {
  const server = read('server.js');
  const worker = read('cloudflare/worker.mjs');
  assert.match(server, /'\/api\/reviews': '\.\/api\/reviews\.js'/);
  assert.match(server, /'\/api\/admin\/reviews': '\.\/api\/admin\/reviews\.js'/);
  assert.match(worker, /\/api\/reviews/);
});

test('admin dashboard exposes a review moderation queue', () => {
  const admin = read('admin.html');
  assert.match(admin, /data-tab="reviews"/);
  assert.match(admin, /loadReviews/);
  assert.match(admin, /data-review-approve/);
  assert.match(admin, /data-review-reject/);
});
