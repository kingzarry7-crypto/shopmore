const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');

test('cancellation and stock release are performed inside one database transaction', () => {
  const migration = fs.readFileSync(require.resolve('../supabase/migrations/20261103180000_atomic_order_cancellation.sql'), 'utf8');
  assert.match(migration, /create or replace function public\.update_order_fulfilment_with_history/i);
  assert.match(migration, /perform public\\.release_order_stock\\(v_order.id\\)/i);
  assert.match(migration, /for update/i);
  assert.match(migration, /insert into public\.order_status_history/i);
  assert.match(migration, /grant execute on function public\.update_order_fulfilment_with_history[\s\S]*to service_role/i);
});

test('admin cancellation route delegates stock release and status history to the atomic RPC', () => {
  const route = fs.readFileSync(require.resolve('../api/admin/orders.js'), 'utf8');
  assert.match(route, /update_order_fulfilment_with_history/);
  assert.doesNotMatch(route, /rpc\/release_order_stock/);
});
