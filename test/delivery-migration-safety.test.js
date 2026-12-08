const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

test('delivery migration adds a separate lifecycle without changing payment or order status', () => {
  const sql = fs.readFileSync(path.join(__dirname, '..', 'supabase/migrations/20261103120000_delivery_management.sql'), 'utf8');
  assert.match(sql, /add column if not exists delivery_status text not null default 'not_started'/i);
  assert.match(sql, /add column if not exists delivery_courier text/i);
  assert.match(sql, /add column if not exists delivery_tracking_reference text/i);
  assert.match(sql, /add column if not exists delivered_at timestamptz/i);
  assert.match(sql, /add column if not exists returned_at timestamptz/i);
  assert.doesNotMatch(sql, /set payment_status\s*=|set status\s*=/i);
});

test('delivery RPC locks orders, validates transitions, and preserves manual-payment dispatch protection', () => {
  const sql = fs.readFileSync(path.join(__dirname, '..', 'supabase/migrations/20261103120000_delivery_management.sql'), 'utf8');
  assert.match(sql, /from public\.orders\s+where id = p_order_id\s+for update/i);
  assert.match(sql, /v_order\.delivery_status = 'packing' and p_delivery_status = 'packed'/i);
  assert.match(sql, /v_order\.delivery_status = 'return_requested' and p_delivery_status = 'returned'/i);
  assert.match(sql, /v_order\.payment_provider in \('opay', 'palmpay'\)/i);
  assert.match(sql, /v_order\.payment_status <> 'paid'/i);
  assert.match(sql, /coalesce\(nullif\(trim\(p_failure_reason\), ''\), delivery_failure_reason\)/i);
  assert.match(sql, /v_order\.delivery_status <> 'delivered' then now\(\)/i);
  assert.match(sql, /v_order\.delivery_status <> 'returned' then now\(\)/i);
});

test('delivery history is private and the delivery RPC is service-role-only', () => {
  const sql = fs.readFileSync(path.join(__dirname, '..', 'supabase/migrations/20261103120000_delivery_management.sql'), 'utf8');
  assert.match(sql, /alter table public\.order_delivery_history enable row level security/i);
  assert.match(sql, /revoke all on table public\.order_delivery_history from public, anon, authenticated, service_role/i);
  assert.match(sql, /grant select, insert on table public\.order_delivery_history to service_role/i);
  assert.match(sql, /revoke all on function public\.update_order_delivery_with_history[\s\S]*?from authenticated/i);
  assert.match(sql, /grant execute on function public\.update_order_delivery_with_history[\s\S]*?to service_role/i);
});

test('product delivery migration preserves legacy unknown origins and old delivery snapshots', () => {
  const sql = fs.readFileSync(path.join(__dirname, '..', 'supabase/migrations/20261208120511_product_delivery_information_legacy_origin_compat.sql'), 'utf8');
  assert.match(sql, /shipping_origin in \('nigeria','overseas','unknown'\)/);
  assert.match(sql, /product_delivery_fee = delivery_fee/);
  assert.match(sql, /delivery_estimate = estimated_delivery/);
  assert.match(sql, /delivery_fee_breakdown = delivery_breakdown/);
});
