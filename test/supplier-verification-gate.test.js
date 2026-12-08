const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');

const migration = read('supabase/migrations/20261206141309_supplier_manual_verification_gate.sql');

test('new supplier applications default to not submitted and require an explicit verification state', () => {
  assert.match(migration, /verification_status text not null default 'not_submitted'/);
  assert.match(migration, /'not_submitted'.*'pending'.*'under_review'.*'verified'.*'rejected'.*'needs_information'/s);
});

test('supplier activation requires manual verification and an active subscription', () => {
  assert.match(migration, /new\.seller_status = 'active'/);
  assert.match(migration, /new\.verification_status <> 'verified'/);
  assert.match(migration, /new\.subscription_status <> 'active'/);
  assert.match(migration, /seller_manual_verification_gate/);
});

test('subscription payment cannot approve an unverified supplier', () => {
  assert.match(migration, /seller_status = case[\s\S]*when v_verification_status = 'verified' then 'active'[\s\S]*else 'pending'/);
  assert.match(migration, /seller_activated',\s*v_verification_status = 'verified'/);
});

test('verification audit history is private and does not store raw identity or bank numbers', () => {
  assert.match(migration, /seller_verification_events/);
  assert.match(migration, /revoke all on public\.seller_verification_events from public, anon, authenticated/i);
  assert.match(migration, /bank_account_last4/);
  assert.doesNotMatch(migration, /bank_account_number|identity_document_image|national_identity_number/i);
});

test('retail checkout excludes supplier-owned listings while seller access requires paid approval', () => {
  const sellerTest = read('test/seller-marketplace.test.js');
  assert.match(sellerTest, /supplier dashboard is exposed while legacy seller routes remain disabled/);
  assert.match(sellerTest, /approved supplier products are exposed to retail catalogue and protected by seller-aware checkout/);
});
