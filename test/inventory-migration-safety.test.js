const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

test('inventory migration locks order rows before idempotent reserve and release operations', () => {
  const sql = fs.readFileSync(path.join(__dirname, '..', 'supabase/migrations/20261103110000_inventory_controls.sql'), 'utf8');
  assert.match(sql, /from public\.orders\s+where id = p_order_id\s+for update/i);
  assert.match(sql, /if v_order\.stock_reserved then\s+return/i);
  assert.match(sql, /if not v_order\.stock_reserved or v_order\.payment_status = 'paid' then\s+return/i);
  assert.match(sql, /group by product_id/i);
});

test('inventory adjustment migration enforces audit, nonnegative stock, RLS, and service-role-only RPC', () => {
  const sql = fs.readFileSync(path.join(__dirname, '..', 'supabase/migrations/20261103110000_inventory_controls.sql'), 'utf8');
  assert.match(sql, /create table if not exists public\.inventory_adjustments/i);
  assert.match(sql, /alter table public\.inventory_adjustments enable row level security/i);
  assert.match(sql, /revoke all on function public\.adjust_product_inventory[\s\S]*?from authenticated/i);
  assert.match(sql, /grant execute on function public\.adjust_product_inventory[\s\S]*?to service_role/i);
  assert.match(sql, /if v_new_stock < 0 then/i);
});
