const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');

const migration = read('supabase/migrations/20261206150000_supplier_b2b_orders_commissions_settlement.sql');
const buyerApi = read('api/b2b/orders.js');
const supplierApi = read('api/supplier/orders.js');
const adminApi = read('api/admin/supplier-settlements.js');
const supplierPage = read('supplier-orders.html');
const adminPage = read('admin.html');
const server = read('server.js');
const cloudflareBuild = read('scripts/build-cloudflare.js');

test('B2B order, payment, commission, and event records are separate private tables', () => {
  for (const name of ['supplier_b2b_orders','supplier_b2b_order_items','supplier_b2b_order_payments','supplier_b2b_commission_ledger','supplier_b2b_order_events','supplier_b2b_settlement_events']) {
    assert.match(migration, new RegExp('create table if not exists public\\.' + name));
    assert.match(migration, new RegExp('alter table public\\.' + name + ' enable row level security'));
  }
  assert.doesNotMatch(migration, /public\.orders|public\.order_items|public\.products/i);
  assert.match(migration, /revoke all on public\.supplier_b2b_orders[\s\S]*from public,anon,authenticated/);
  assert.match(migration, /grant all on public\.supplier_b2b_orders[\s\S]*to service_role/);
});

test('buyer order request requires a buyer identity, one supplier, valid unique lines, and a current approved supplier', () => {
  assert.match(buyerApi, /requireUser\(req, res\)/);
  assert.match(buyerApi, /p_buyer_id: session\.user\.id/);
  assert.match(buyerApi, /p_supplier_id: supplierId/);
  assert.match(buyerApi, /seen\.has\(listingId\)/);
  assert.match(migration, /p_buyer_id is null/);
  assert.match(migration, /v_supplier\.verification_status<>'verified'/);
  assert.match(migration, /v_supplier\.seller_status<>'active'/);
  assert.match(migration, /v_supplier\.subscription_status<>'active'/);
  assert.match(migration, /v_supplier\.current_period_end<=now\(\)/);
});

test('wholesale prices are selected server-side from quantity breaks and client price input is not accepted', () => {
  assert.match(migration, /where tier\.listing_id=v_listing_id and tier\.minimum_quantity<=v_qty/);
  assert.match(migration, /order by tier\.minimum_quantity desc limit 1/);
  assert.match(migration, /v_qty<v_listing\.minimum_order_quantity/);
  assert.match(buyerApi, /return \{ listing_id: listingId, quantity \}/);
  const createOrderHandler = buyerApi.slice(buyerApi.indexOf(\"if (req.method === 'POST')\"), buyerApi.indexOf(\"if (req.method === 'PATCH')\"));
  assert.doesNotMatch(createOrderHandler, /unitPrice|unit_price|lineTotal|totalPrice/);
  const createOrderHandler = buyerApi.slice(buyerApi.indexOf("if (req.method === 'POST')"), buyerApi.indexOf("if (req.method === 'PATCH')"));
  assert.doesNotMatch(createOrderHandler, /unitPrice|unit_price|lineTotal|totalPrice/);
});

test('requesting an order does not reserve stock or start a payment', () => {
  assert.match(migration, /payment_status='not_started'/);
  assert.match(migration, /'payment_enabled',false,'stock_reserved',false/);
  assert.doesNotMatch(migration.slice(migration.indexOf('create or replace function public.create_supplier_b2b_order_request'),migration.indexOf('create or replace function public.update_supplier_b2b_order')), /update public\.supplier_product_listings set[\s\S]*available_quantity=available_quantity-/);
  assert.match(buyerApi, /No payment has been taken and stock is not reserved/);
});

test('supplier order actions are scoped to the authenticated supplier and payment is required before processing or dispatch', () => {
  assert.match(supplierApi, /requireUser\(req, res\)/);
  assert.match(supplierApi, /p_supplier_id: session\.user\.id/);
  assert.match(migration, /where id=p_order_id and supplier_id=p_supplier_id for update/);
  assert.match(migration, /case when p_action='reject' then 'rejected' else p_action end/);
  assert.match(migration, /v_order\.status<>'paid' or v_order\.payment_status<>'paid'/);
  assert.match(migration, /A verified paid order is required before dispatch/);
  assert.match(supplierApi, /action === 'shipped'/);
});

test('payment confirmation is a service-role-only trusted integration RPC with exact amount and unique reference checks', () => {
  assert.match(migration, /create or replace function public\.confirm_supplier_b2b_order_payment/);
  assert.match(migration, /round\(p_paid_amount,2\)<>v_order\.subtotal/);
  assert.match(migration, /provider_reference=p_provider_reference/);
  assert.match(migration, /revoke all on function public\.confirm_supplier_b2b_order_payment[\s\S]*from public,anon,authenticated/);
  assert.match(migration, /grant execute on function public\.confirm_supplier_b2b_order_payment[\s\S]*to service_role/);
  assert.doesNotMatch(buyerApi + supplierApi + adminApi, /confirm_supplier_b2b_order_payment/);
});

test('commission rate is snapshotted from the supplier selected plan, not hard-coded to 5 percent', () => {
  assert.match(migration, /v_plan_id := v_supplier\.selected_plan_id/);
  assert.match(migration, /select commission_rate into v_rate from public\.supplier_subscription_plans/);
  assert.match(migration, /round\(oi\.line_total\*v_rate,2\)/);
  assert.match(migration, /commission_rate numeric\(5,4\) not null check \(commission_rate between 0 and 0\.25\)/);
  assert.doesNotMatch(migration, /0\.05|5 percent|5%/);
});

test('verified payment decrements listing stock atomically and creates commission ledger entries once per order line', () => {
  assert.match(migration, /available_quantity=available_quantity-v_item\.quantity/);
  assert.match(migration, /available_quantity>=v_item\.quantity/);
  assert.match(migration, /on conflict\(order_item_id\) do nothing/);
  assert.match(migration, /round\(oi\.line_total-round\(oi\.line_total\*v_rate,2\),2\),'awaiting_delivery'/);
});

test('buyer receipt confirmation starts a seven-day dispute period and disputes hold settlement', () => {
  assert.match(migration, /now\(\)\+interval '7 days'/);
  assert.match(migration, /settlement_status='dispute_window'/);
  assert.match(migration, /v_order\.dispute_deadline/);
  assert.match(migration, /settlement_status='held_dispute'/);
  assert.match(migration, /supplier_b2b_settlement_events/);
  assert.match(migration, /'eligible_for_review','dispute_window','eligible_for_review'/);
  assert.match(migration, /The order is outside the dispute window/);
});

test('settlement eligibility changes only after the dispute deadline and never transfers funds', () => {
  assert.match(migration, /ledger\.eligible_at<=coalesce\(p_checked_at,now\(\)\)/);
  assert.match(migration, /o\.status='delivered' and o\.payment_status='paid'/);
  assert.match(migration, /ledger\.settlement_status='dispute_window'/);
  assert.match(migration, /'money_transferred',false/);
  assert.match(adminApi, /payout_enabled:false/);
  assert.match(adminApi, /No escrow, automatic payout or bank transfer/);
});

test('buyer responses do not disclose supplier commission or net payout data', () => {
  assert.doesNotMatch(buyerApi, /supplier_b2b_commission_ledger|commission_rate|commission_amount|supplier_net/);
  assert.match(supplierPage, /Your net/);
});

test('buyer, supplier and admin APIs enforce their own session or allowlist boundary', () => {
  assert.match(buyerApi, /requireUser\(req, res\)/);
  assert.match(supplierApi, /requireUser\(req, res\)/);
  assert.match(adminApi, /requireAdmin\(req, res\)/);
  assert.match(adminApi, /limit=200/);
});

test('B2B routes and supplier order page are registered in Node and Cloudflare', () => {
  assert.match(server, /'\/api\/b2b\/orders': '\.\/api\/b2b\/orders\.js'/);
  assert.match(server, /'\/api\/supplier\/orders': '\.\/api\/supplier\/orders\.js'/);
  assert.match(server, /'\/api\/admin\/supplier-settlements': '\.\/api\/admin\/supplier-settlements\.js'/);
  assert.match(server, /'supplier-orders\.html'/);
  assert.match(cloudflareBuild, /supplier-orders\.html/);
});

test('supplier workspace supports order review while stating that payments and payouts are disabled', () => {
  assert.match(supplierPage, /Accept request/);
  assert.match(supplierPage, /Reject request/);
  assert.match(supplierPage, /Start processing/);
  assert.match(supplierPage, /Mark as dispatched/);
  assert.match(supplierPage, /Payment collection is not enabled/);
  assert.match(supplierPage, /No supplier payment or payout is initiated/);
});

test('admin has a read-only commission and settlement ledger panel', () => {
  assert.match(adminPage, /B2B supplier commission & settlement ledger/);
  assert.match(adminPage, /loadSupplierSettlements/);
  assert.match(adminPage, /eligible_for_review/);
  assert.match(adminPage, /does not transfer money/);
});

test('B2B order and supplier pages contain valid inline JavaScript and no payment gateway calls', () => {
  const scripts=[...supplierPage.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)]
    .filter(match=>!/\bsrc\s*=/.test(match[1])).map(match=>match[2]).filter(source=>source.trim());
  assert.equal(scripts.length,1);
  assert.doesNotThrow(()=>new vm.Script(scripts[0]));
  assert.doesNotMatch(buyerApi+supplierApi+adminApi+supplierPage,/api\.flutterwave\.com|api\.paystack\.co|FLW_SECRET_KEY|PAYSTACK_SECRET_KEY|checkout_url|payment_link/i);
});

test('existing B2C catalogue and checkout code remain unchanged and supplier-owned products stay excluded', () => {
  const products=read('api/products.js');
  const orders=read('api/orders.js');
  assert.match(products,/seller_id=is\.null/);
  assert.match(orders,/seller_id=is\.null/);
  assert.doesNotMatch(buyerApi+supplierApi,/\/rest\/v1\/orders|\/rest\/v1\/order_items/);
});
