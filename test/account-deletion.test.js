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
  assert.match(api, /status=in\.\(pending,processing,shipped\)/);
  assert.match(api, /Your account cannot be deleted while an order is pending/);
});

test('account deletion anonymises completed order details before deleting auth identity', () => {
  const api = fs.readFileSync(path.join(root, 'api/account.js'), 'utf8');
  assert.match(api, /user_id: null, first_name: 'Deleted', last_name: 'Customer'/);
  assert.match(api, /email: 'deleted@account\.invalid'/);
  assert.match(api, /discount_redemptions/);
  assert.match(api, /auth\/v1\/admin\/users/);
  assert.match(api, /isConfiguredAdmin\(session\.user\.email\)/);
});

test('atomic database deletion anonymises order PII, retains financial rows and deletes the auth user', () => {
  const migration = fs.readFileSync(path.join(root, 'supabase/migrations/20261202160000_customer_account_deletion.sql'), 'utf8');
  assert.match(migration, /create or replace function public\.delete_shopmore_customer_account/i);
  assert.match(migration, /first_name = 'Deleted'[\s\S]*?email = 'deleted@account\.invalid'/);
  assert.match(migration, /update public\.discount_redemptions[\s\S]*?set user_id = null/i);
  assert.match(migration, /delete from auth\.users where id = p_user_id/i);
  assert.match(migration, /grant execute on function public\.delete_shopmore_customer_account\(uuid\) to service_role/i);
});
