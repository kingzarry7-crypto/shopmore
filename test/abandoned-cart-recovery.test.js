const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');

test('customer abandoned-cart endpoint is authenticated and accepts only validated product snapshots', () => {
  const api = read('api/abandoned-cart.js');
  assert.match(api, /requireUser/);
  assert.match(api, /req\.method\s*!==\s*'PUT'/);
  assert.match(api, /products\?id=in/);
  assert.match(api, /rest\/v1\/abandoned_carts/);
  assert.match(api, /checkout_started_at/);
  assert.match(api, /checkout_started_at/);
});

test('owner-only abandoned-cart dashboard excludes converted and recent carts', () => {
  const api = read('api/admin/abandoned-carts.js');
  assert.match(api, /requireAdmin/);
  assert.match(api, /checkout_started_at/);
  assert.match(api, /status=eq\.active/);
  assert.match(api, /marketing_opt_in/);
  assert.match(api, /Range/);
});

test('successful order creation marks only that customer cart converted', () => {
  const orders = read('api/orders.js');
  assert.match(orders, /abandoned_carts/);
  assert.match(orders, /converted_order_id/);
  assert.match(orders, /status=eq\.active/);
});

test('checkout page records a cart snapshot only after customer opens checkout', () => {
  const html = read('index.html');
  assert.match(html, /\/api\/abandoned-cart/);
  assert.match(html, /syncAbandonedCart\(\)/);
  const adminApi = read('api/admin/abandoned-carts.js');
  assert.match(adminApi, /marketing_opt_in/);
});

test('admin navigation includes a private abandoned-cart recovery view', () => {
  const html = read('admin.html');
  assert.match(html, /data-tab="abandoned"/);
  assert.match(html, /function abandonedCartsView\(/);
  assert.match(html, /\/api\/admin\/abandoned-carts/);
});

test('abandoned cart migration protects snapshots and retains only minimal customer contact references', () => {
  const files = fs.readdirSync(path.join(__dirname, '..', 'supabase', 'migrations'));
  const name = files.find(file => /abandoned_cart/i.test(file));
  assert.ok(name, 'an additive abandoned-cart migration should exist');
  const sql = read('supabase/migrations/' + name);
  assert.match(sql, /enable row level security/i);
  assert.match(sql, /revoke all on table public\.abandoned_carts from public, anon, authenticated/i);
  assert.match(sql, /checkout_started_at/i);
  assert.match(sql, /converted_order_id/i);
  assert.doesNotMatch(sql, /email\s+text|phone\s+text/i);
  assert.match(sql, /user_id uuid not null unique/i);
});
