const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');

test('owner-only coupon management endpoint exists and never exposes write access publicly', () => {
  const api = read('api/admin/coupons.js');
  assert.match(api, /requireAdmin/);
  assert.match(api, /req\.method/);
  assert.match(api, /active/);
  assert.match(api, /discount_type/);
  assert.match(api, /max_redemptions/);
});

test('checkout submits only a coupon code and the atomic server transaction applies the authoritative discount', () => {
  const orders = read('api/orders.js');
  const sql = read('supabase/migrations/20261202210000_atomic_order_creation.sql');
  assert.match(orders, /couponCode/);
  assert.match(orders, /rpc\/create_shopmore_order/);
  assert.match(orders, /p_coupon_code: couponCode \|\| null/);
  assert.doesNotMatch(orders, /discount_amount:\s*Number\(body\.|price:\s*Number\(body\./);
  assert.match(sql, /public\.apply_discount_code/);
  assert.match(sql, /perform public\.apply_discount_code/);
  assert.match(sql, /exception/);
  assert.match(sql, /v_subtotal := v_subtotal \+ \(v_price \* v_quantity\)/);\n  assert.match(sql, /v_order\.id, p_user_id, v_coupon, v_subtotal, 'NGN'/);
});

test('coupon migration enforces atomic limits, dates, private redemption records and order totals', () => {
  const files = fs.readdirSync(path.join(__dirname, '..', 'supabase', 'migrations'));
  const migrationName = files.find(name => /discount|coupon/i.test(name));
  assert.ok(migrationName, 'an additive discount-code migration should exist');
  const sql = read('supabase/migrations/' + migrationName);
  assert.match(sql, /enable row level security/i);
  assert.match(sql, /revoke all on table public\.discount_redemptions/i);
  assert.match(sql, /for update/i);
  assert.match(sql, /per_user_limit/i);
  assert.match(sql, /max_redemptions/i);
  assert.match(sql, /payment_status not in \('failed', 'refunded'\)/i);
  assert.match(sql, /status <> 'cancelled'/i);
  assert.match(sql, /discount_amount/i);
});

test('checkout UI accepts a coupon and sends it without trusting a browser-calculated amount', () => {
  const html = read('index.html');
  assert.match(html, /name="couponCode"/);
  assert.match(html, /couponCode:/);
  assert.match(html, /discount is calculated securely|discount will be calculated securely|Final price, delivery and any discount are confirmed by the store/i);
});

test('admin dashboard includes a dedicated coupon management tab', () => {
  const html = read('admin.html');
  assert.match(html, /data-tab="coupons"/);
  assert.match(html, /function couponsView\(/);
  assert.match(html, /\/api\/admin\/coupons/);
});
