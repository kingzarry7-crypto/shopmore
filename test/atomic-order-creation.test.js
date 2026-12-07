const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');

test('checkout creates order, items, discounts and stock reservation through one atomic RPC', () => {
  const api = read('api/orders.js');
  const sql = read('supabase/migrations/20261202210000_atomic_order_creation.sql');
  assert.match(api, /rpc\/create_shopmore_order/);
  assert.match(api, /p_user_id: session\.user\.id/);
  assert.match(api, /p_items: orderItems/);
  assert.match(api, /p_coupon_code: couponCode \|\| null/);
  assert.doesNotMatch(api, /method: 'POST'[\s\S]{0,120}\/rest\/v1\/orders/);
  assert.doesNotMatch(api, /\/rest\/v1\/order_items|\/rpc\/reserve_order_stock/);
  assert.match(sql, /create or replace function public\.create_shopmore_order/i);
  assert.match(sql, /security invoker/i);
  assert.match(sql, /set search_path = pg_catalog, public, pg_temp/i);
  assert.match(sql, /revoke all on function public\.create_shopmore_order[\s\S]*from public, anon, authenticated/i);
  assert.match(sql, /grant execute on function public\.create_shopmore_order[\s\S]*to service_role/i);
});

test('order transaction derives prices and item snapshots from locked catalog rows', () => {
  const sql = read('supabase/migrations/20261202210000_atomic_order_creation.sql');
  assert.match(sql, /from public\.products[\s\S]*for update/i);
  assert.match(sql, /from public\.product_variants[\s\S]*for update/i);
  assert.match(sql, /v_price := v_variant\.price/);
  assert.match(sql, /v_price := v_product\.price/);
  assert.match(sql, /v_product\.title/);
  assert.match(sql, /v_product\.seller_id/);
  assert.match(sql, /seller_id is null/i);
  assert.match(sql, /v_subtotal := v_subtotal \+ \(v_price \* v_quantity\)/);
});

test('parent order and item snapshots are inserted before the atomic stock reservation', () => {
  const sql = read('supabase/migrations/20261202210000_atomic_order_creation.sql');
  const orderInsert = sql.indexOf('insert into public.orders');
  const itemInsert = sql.indexOf('insert into public.order_items');
  const reserve = sql.indexOf('perform public.reserve_order_stock');
  assert.ok(orderInsert >= 0 && itemInsert > orderInsert && reserve > itemInsert);
  assert.match(sql, /public\.reserve_order_stock\(v_order\.id\)/);
  assert.match(sql, /returns jsonb[\s\S]*exception/);
});

test('coupon failure rolls back the whole order while automatic promotion remains optional', () => {
  const sql = read('supabase/migrations/20261202210000_atomic_order_creation.sql');
  assert.match(sql, /perform public\.apply_discount_code/);
  assert.match(sql, /public\.apply_automatic_promotion/);
  assert.match(sql, /exception when others/);
  assert.match(sql, /v_promotion_result := null/);
  assert.match(sql, /return jsonb_build_object/);
});

test('client-supplied prices and totals are not sent to the order transaction', () => {
  const api = read('api/orders.js');
  assert.match(api, /product_id: String\(item\.id/);
  assert.match(api, /quantity: Number\(item\.qty\)/);
  assert.match(api, /variant_id:\s*variant\s*\?\s*String\(variant\.id\)\s*:\s*null/);
  assert.doesNotMatch(api, /price:\s*Number\(item\.|subtotal:\s*body\.|total:\s*body\./);
});

test('new Flutterwave customer orders cannot bypass the ₦15,000 database minimum', () => {
  const migration = read('supabase/migrations/20261207150000_shopmore_cart_minimum_order.sql');
  const api = read('api/orders.js');
  assert.match(migration, /before insert on public\.orders/i);
  assert.match(migration, /new\.subtotal[\s\S]*< 15000/i);
  assert.match(api, /verifiedSubtotal[\s\S]*verifiedSubtotal < 15000/);
  assert.match(api, /variant \? Number\(variant\.price\) : Number\(product && product\.price\)/);
});
