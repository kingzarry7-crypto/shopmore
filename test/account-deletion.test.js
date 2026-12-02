const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');

test('account deletion preserves anonymised orders and payment audit records', () => {
  const migration = fs.readFileSync(path.join(root, 'supabase/migrations/20261202160000_customer_account_deletion.sql'), 'utf8');
  assert.match(migration, /alter table public\.orders alter column user_id drop not null/i);
  assert.match(migration, /foreign key \(user_id\) references public\.profiles\(id\) on delete set null/i);
  assert.match(migration, /alter table public\.discount_redemptions alter column user_id drop not null/i);
  assert.match(migration, /foreign key \(user_id\) references auth\.users\(id\) on delete set null/i);
  assert.match(migration, /admin_order_notes_created_by_fkey[\s\S]*?on delete set null/i);
  assert.match(migration, /order_status_history_changed_by_fkey[\s\S]*?on delete set null/i);
});

test('account deletion requires explicit typed confirmation and refuses open orders', () => {
  const api = fs.readFileSync(path.join(root, 'api/account.js'), 'utf8');
  assert.match(api, /req\.method !== 'DELETE'/);
  assert.match(api, /body\.confirmation !== 'DELETE'/);
  assert.match(api, /status=in\.\(pending,paid,processing,shipped\)/);
  assert.match(api, /Your account cannot be deleted while an order is pending/);
});

test('account deletion API delegates to the database transaction and protects the configured owner', () => {
  const api = fs.readFileSync(path.join(root, 'api/account.js'), 'utf8');
  assert.match(api, /delete_shopmore_customer_account/);
  assert.match(api, /isConfiguredAdmin\(session\.user\.email\)/);
  assert.doesNotMatch(api, /delete from auth\.users/i);
});

test('private service-role transaction anonymises order PII and deletes auth identity atomically', () => {
  const migration = fs.readFileSync(path.join(root, 'supabase/migrations/20261202160000_customer_account_deletion.sql'), 'utf8');
  assert.match(migration, /create or replace function private\.delete_shopmore_customer_account/i);
  assert.match(migration, /security definer[\s\S]*?SERVICE_ROLE_REQUIRED/);
  assert.match(migration, /first_name = 'Deleted'[\s\S]*?email = 'deleted@account\.invalid'/);
  assert.match(migration, /update public\.discount_redemptions[\s\S]*?set user_id = null/i);
  assert.match(migration, /delete from auth\.users where id = p_user_id/i);
  assert.match(migration, /grant execute on function private\.delete_shopmore_customer_account\(uuid\) to service_role/i);
  assert.match(migration, /grant execute on function public\.delete_shopmore_customer_account\(uuid\) to service_role/i);
});

test('account deletion anonymises retained audit actor labels and safely detaches profile authors', () => {
  const migration = fs.readFileSync(path.join(root, 'supabase/migrations/20261202160000_customer_account_deletion.sql'), 'utf8');
  assert.match(migration, /created_by_email = 'Deleted account'/);
  assert.match(migration, /changed_by_email = 'Deleted account'/);
  assert.match(migration, /messages_created_by_fkey[\s\S]*?on delete set null/);
  assert.match(migration, /broadcasts_created_by_fkey[\s\S]*?on delete set null/);
  assert.match(migration, /status in \('pending', 'paid', 'processing', 'shipped'\)/);
});

test('account deletion retains payment, refund, delivery and inventory audit rows without FK blockers', () => {
  const migration = fs.readFileSync(path.join(root, 'supabase/migrations/20261202160000_customer_account_deletion.sql'), 'utf8');
  for (const constraint of [
    'manual_payment_verifications_verified_by_fkey',
    'inventory_adjustments_adjusted_by_fkey',
    'order_delivery_history_changed_by_fkey',
    'order_refunds_refunded_by_fkey',
    'manual_payment_rejections_rejected_by_fkey',
    'variant_inventory_adjustments_adjusted_by_fkey',
    'messages_created_by_fkey',
    'broadcasts_created_by_fkey'
  ]) {
    assert.match(migration, new RegExp(constraint + '[\\s\\S]*?on delete set null'));
  }
  assert.match(migration, /manual_payment_rejections set rejected_by_email = 'Deleted account'/);
  assert.match(migration, /order_delivery_history set changed_by_email = 'Deleted account'/);
  assert.match(migration, /inventory_adjustments set adjusted_by_email = 'Deleted account'/);
  assert.match(migration, /variant_inventory_adjustments set adjusted_by_email = 'Deleted account'/);
});

test('storage objects are deleted only after the account transaction succeeds', () => {
  const api = fs.readFileSync(path.join(root, 'api/account.js'), 'utf8');
  const transaction = api.indexOf('delete_shopmore_customer_account');
  const cleanup = api.indexOf("'/storage/v1/object/' + cleanup.bucket");
  assert.ok(transaction >= 0 && cleanup > transaction);
});

test('seller accounts are protected from customer self-deletion', () => {
  const api = fs.readFileSync(path.join(root, 'api/account.js'), 'utf8');
  const migration = fs.readFileSync(path.join(root, 'supabase/migrations/20261202160000_customer_account_deletion.sql'), 'utf8');
  assert.match(api, /seller_accounts\?user_id=eq\./);
  assert.match(api, /active seller profile or seller records/);
  assert.match(migration, /from public\.seller_accounts[\s\S]*?SELLER_ACCOUNT_REQUIRES_SUPPORT/);
});
test('account deletion removes profile and customer support attachment storage objects', () => {
  const api = fs.readFileSync(path.join(root, 'api/account.js'), 'utf8');
  assert.match(api, /profile-avatars/);
  assert.match(api, /support-attachments/);
  assert.match(api, /support_conversations\?user_id=eq\./);
});
