const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const migration = fs.readFileSync(
  path.join(__dirname, '..', 'supabase/migrations/20261208170000_restrict_anonymous_table_grants.sql'),
  'utf8'
);

test('anonymous grant hardening removes direct access to customer and order tables', () => {
  assert.match(migration, /revoke all privileges on table[\s\S]*public\.orders[\s\S]*public\.order_items[\s\S]*public\.profiles[\s\S]*from anon/i);
});

test('anonymous catalogue access remains read-only', () => {
  assert.match(migration, /revoke insert, update, delete, truncate, references, trigger[\s\S]*public\.products[\s\S]*from anon/i);
  assert.match(migration, /grant select on table public\.products to anon/i);
});

test('grant migration is transactional and warns against unreviewed production application', () => {
  assert.match(migration, /begin;/i);
  assert.match(migration, /commit;/i);
  assert.match(migration, /Do not apply until production migration history has been reconciled/i);
});

test('supplier eligibility policy retains its narrow column-level dependency', () => {
  const supplierMigration = fs.readFileSync(
    path.join(__dirname, '..', 'supabase/migrations/20261105014500_seller_marketplace_flutterwave.sql'),
    'utf8'
  );
  assert.match(supplierMigration, /grant select \(user_id,seller_status,subscription_status,current_period_end\) on public\.seller_accounts to anon, authenticated/i);
});

test('anonymous hardening preserves the narrow seller-account column grants', () => {
  assert.doesNotMatch(migration, /revoke\s+(?:all\s+privileges|select)[\s\S]{0,160}seller_accounts/i);
  assert.match(migration, /grant select on table public\.products to anon/i);
});
