const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');

test('admin allowlist helper is unavailable to anonymous users while authenticated RLS still works', () => {
  const migration = fs.readFileSync(require.resolve('../supabase/migrations/20261103170000_harden_admin_policy_helper.sql'), 'utf8');
  assert.match(migration, /revoke all on function public\.is_admin\(\) from public/i);
  assert.match(migration, /revoke all on function public\.is_admin\(\) from anon/i);
  assert.match(migration, /grant execute on function public\.is_admin\(\) to authenticated/i);
  assert.match(migration, /products_anon_read[\s\S]*to anon[\s\S]*active = true/i);
  assert.match(migration, /products_authenticated_read[\s\S]*to authenticated[\s\S]*is_admin\(\)/i);
  assert.match(migration, /create index if not exists idx_broadcasts_created_by/i);
  assert.match(migration, /create index if not exists idx_messages_created_by/i);
  assert.match(migration, /create index if not exists idx_messages_user_id/i);
  assert.match(migration, /create index if not exists idx_order_items_order_id/i);
  assert.match(migration, /create index if not exists idx_order_items_product_id/i);
  assert.match(migration, /create index if not exists idx_orders_user_id/i);
});

test('existing-project admin setup script grants helper execution only to authenticated sessions', () => {
  const sql = fs.readFileSync(require.resolve('../supabase/admin-allowlist.sql'), 'utf8');
  assert.match(sql, /revoke all on function public\.is_admin\(\) from public, anon/i);
  assert.match(sql, /grant execute on function public\.is_admin\(\) to authenticated/i);
});
