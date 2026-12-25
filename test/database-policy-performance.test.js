const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const migration = fs.readFileSync(
  path.join(__dirname, '..', 'supabase/migrations/20261208160000_optimize_customer_rls_and_messages_index.sql'),
  'utf8'
);

test('customer-owned RLS policies evaluate auth.uid once per statement', () => {
  const policies = [
    'customer_addresses_self_delete',
    'customer_addresses_self_insert',
    'customer_addresses_self_select',
    'customer_addresses_self_update',
    'messages_customer_mark_read',
    'messages_customer_read',
    'messages_self_read',
    'order_items_self_read',
    'orders_self_read',
    'profiles_self',
    'saved_items_customer_select',
  ];

  for (const policy of policies) {
    const start = migration.indexOf(`ALTER POLICY ${policy}`);
    assert.notEqual(start, -1, `missing optimized policy: ${policy}`);
    const next = migration.indexOf('ALTER POLICY ', start + 1);
    const block = migration.slice(start, next === -1 ? migration.length : next);
    assert.match(block, /\(SELECT auth\.uid\(\)\)/i, `${policy} should use a statement-scoped auth.uid()`);
    assert.doesNotMatch(block, /(?<!SELECT )auth\.uid\(\)/i, `${policy} should not call auth.uid() per row`);
  }
});

test('message unread index cleanup removes only the verified duplicate', () => {
  assert.match(migration, /DROP INDEX IF EXISTS public\.messages_unread_idx;/i);
  assert.doesNotMatch(migration, /DROP INDEX[^;]*messages_user_unread_created_idx/i);
  assert.match(migration, /Keep messages_user_unread_created_idx/i);
});
