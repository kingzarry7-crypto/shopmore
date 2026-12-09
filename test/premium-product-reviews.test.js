const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const api = fs.readFileSync(path.join(root, 'api/reviews.js'), 'utf8');
const migration = fs.readFileSync(path.join(root, 'supabase/migrations/20261209000100_premium_product_reviews.sql'), 'utf8');
const accountApi = fs.readFileSync(path.join(root, 'api/account.js'), 'utf8');

test('premium review cards render real customer profile details and initials fallback', () => {
  assert.match(api, /profiles\?id=in\.\(/);
  assert.match(api, /avatar_url/);
  assert.match(html, /product-review-avatar-fallback/);
  assert.match(html, /product-review-customer/);
});

test('verified purchase badge remains based on the server-verified purchase flag', () => {
  assert.match(api, /verified_purchase: review\.verified_purchase === true/);
  assert.match(html, /review\.verified_purchase\?/);
  assert.match(html, /Verified purchase/);
});

test('customers can attach up to three product photos with a private-owner upload path', () => {
  assert.match(html, /data-review-photos/);
  assert.match(html, /files\.length>3/);
  assert.match(html, /review-photos/);
  assert.match(api, /action === 'photos'/);
  assert.match(migration, /review_photos_user_insert/);
  assert.match(migration, /file_size_limit/);
});

test('helpful votes are authenticated, unique per customer and counted in the database', () => {
  assert.match(html, /data-review-helpful/);
  assert.match(api, /action === 'helpful'/);
  assert.match(migration, /unique \(review_id, user_id\)/);
  assert.match(migration, /refresh_product_review_helpful_count/);
});

test('customer account deletion also removes review photo objects', () => {
  assert.match(accountApi, /listStorageFiles\('review-photos', userId\)/);
  assert.match(accountApi, /bucket: 'review-photos'/);
});
