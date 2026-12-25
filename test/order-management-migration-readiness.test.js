const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const migrations = path.join(root, 'supabase', 'migrations');
const read = name => fs.readFileSync(path.join(migrations, name), 'utf8');

test('order-management repair migrations are present and contain their required objects', () => {
  const requirements = [
    ['20261103090000_manual_payment_verification_audit.sql', /payment.*verification|audit/i],
    ['20261103100000_admin_order_notes_and_status_history.sql', /create table if not exists public\.admin_order_notes/i, /create table if not exists public\.order_status_history/i, /update_order_fulfilment_with_history/i],
    ['20261103110000_inventory_controls.sql', /release_order_stock/i],
    ['20261103120000_delivery_management.sql', /create table if not exists public\.order_delivery_history/i, /update_order_delivery_with_history/i, /delivery_status/i],
    ['20261103130000_discount_codes_and_redemptions.sql', /discount_codes/i],
    ['20261103140000_abandoned_cart_recovery.sql', /create table if not exists public\.abandoned_carts/i, /converted_order_id/i],
    ['20261103160000_manual_refund_records.sql', /refund/i],
    ['20261103170000_harden_admin_policy_helper.sql', /is_admin/i],
    ['20261103180000_atomic_order_cancellation.sql', /release_order_stock/i, /update_order_fulfilment_with_history/i]
  ];

  for (const [file, ...patterns] of requirements) {
    assert.ok(fs.existsSync(path.join(migrations, file)), file + ' must exist');
    const sql = read(file);
    for (const pattern of patterns) assert.match(sql, pattern, file + ' must include ' + pattern);
  }
});

test('order-management rollout runbook warns against replaying checkout or confirming payment', () => {
  const runbook = fs.readFileSync(path.join(root, 'docs', 'order-management-production-repair.md'), 'utf8');
  assert.match(runbook, /Do not replay checkout requests/i);
  assert.match(runbook, /Never send a real transfer/i);
  assert.match(runbook, /does not apply production migrations/i);
});
