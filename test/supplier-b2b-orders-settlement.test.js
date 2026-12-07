const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');

const migration = read('supabase/migrations/20261206141323_supplier_b2b_orders_commissions_settlement.sql');
const buyerApi = read('api/b2b/orders.js');
const supplierApi = read('api/supplier/orders.js');
const adminApi = read('api/admin/supplier-settlements.js');
const supplierPage = read('supplier-orders.html');
const adminPage = read('admin.html');
const server = read('server.js');
const cloudflareBuild = read('scripts/build-cloudflare.js');

test('B2B order, payment, commission, and event records are separate private tables', () => {
  for (const name of ['supplier_b2b_orders','supplier_b2b_order_items','supplier_b2b_order_payments','supplier_b2b_commission_ledger','supplier_b2b_order_events','supplier_b2b_settlement_events']) {
    assert.match(migration, new RegExp('create table if not exists public\\\\.' + name));
    assert.match(migration, new RegExp('alter table public\\\\.' + name + ' enable row level security'));
  }
  assert.doesNotMatch(migration, /public\\.orders|public\\.order_items|public\\.products/i);
  assert.match(migration, /revoke all on public\\.supplier_b2b_orders[\\s\\S]*from public,anon,authenticated/);
  assert.match(migration, /grant all on public\\.supplier_b2b_orders[\\s\\S]*to service_role/);
});

// B2B wholesale requests are deliberately payment-disabled. The settlement
// ledger is separate from the retail Flutterwave checkout and has no payout API.
test('B2B settlement view is read-only and does not initiate a supplier payout', () => {
  assert.match(adminApi, /payout_enabled:false/);
  assert.match(adminApi, /Supplier settlement entries are ledger records only; payout is not enabled here/);
  assert.match(buyerApi, /payment_enabled: false/);
  assert.match(buyerApi, /No payment has been taken and stock is not reserved/);
  assert.match(supplierPage, /Payment collection is not enabled/);
});

test('buyer, supplier and admin APIs enforce their own session or allowlist boundary', () => {
  assert.match(buyerApi, /requireUser\\(req, res\\)/);
  assert.match(supplierApi, /requireUser\\(req, res\\)/);
  assert.match(adminApi, /requireAdmin\\(req, res\\)/);
  assert.match(adminApi, /limit=200/);
});

test('B2B routes and supplier order page are registered in Node and Cloudflare', () => {
  assert.match(server, /'\\/api\\/b2b\\/orders': '\\.\\/api\\/b2b\\/orders\\.js'/);
  assert.match(server, /'\\/api\\/supplier\\/orders': '\\.\\/api\\/supplier\\/orders\\.js'/);
  assert.match(server, /'\\/api\\/admin\\/supplier-settlements': '\\.\\/api\\/admin\\/supplier-settlements\\.js'/);
  assert.match(server, /'supplier-orders\\.html'/);
  assert.match(cloudflareBuild, /supplier-orders\\.html/);
});

test('supplier workspace states that payment collection and payouts are not enabled', () => {
  assert.match(supplierPage, /Payment collection is not enabled/);
  assert.match(supplierPage, /No supplier payment or payout is initiated/);
});

// Keep VM parsing coverage for the inline supplier workspace script.
test('supplier workspace inline JavaScript is syntactically valid', () => {
  const scripts=[...supplierPage.matchAll(/<script\\b([^>]*)>([\\s\\S]*?)<\\/script>/gi)].filter(match=>!/\\bsrc\\s*=/.test(match[1])).map(match=>match[2]).filter(source=>source.trim());
  assert.equal(scripts.length,1);
  assert.doesNotThrow(()=>new vm.Script(scripts[0]));
  assert.doesNotMatch(buyerApi+supplierApi+adminApi+supplierPage,/api\\.flutterwave\\.com|api\\.paystack\\.co|FLW_SECRET_KEY|PAYSTACK_SECRET_KEY|checkout_url|payment_link/i);
});
