const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');

const migration = read('supabase/migrations/20261206141325_supplier_b2b_admin_dispute_review.sql');
const api = read('api/admin/b2b-disputes.js');
const adminPage = read('admin.html');
const server = read('server.js');
const orderMigration = read('supabase/migrations/20261206141323_supplier_b2b_orders_commissions_settlement.sql');
const buyerApi = read('api/b2b/orders.js');
const supplierApi = read('api/supplier/orders.js');

test('dispute reviews and decision history are private service-role tables', () => {
  assert.match(migration, /create table if not exists public\.supplier_b2b_dispute_reviews/);
  assert.match(migration, /create table if not exists public\.supplier_b2b_dispute_review_events/);
  assert.match(migration, /alter table public\.supplier_b2b_dispute_reviews enable row level security/);
  assert.match(migration, /alter table public\.supplier_b2b_dispute_review_events enable row level security/);
  assert.match(migration, /revoke all on public\.supplier_b2b_dispute_reviews, public\.supplier_b2b_dispute_review_events\s+from public, anon, authenticated/i);
  assert.match(migration, /grant all on public\.supplier_b2b_dispute_reviews, public\.supplier_b2b_dispute_review_events\s+to service_role/i);
  assert.match(migration, /order_id uuid not null unique references/);
});

test('every newly opened dispute automatically creates one review case and audit entry', () => {
  assert.match(migration, /after insert on public\.supplier_b2b_order_events/);
  assert.match(migration, /if new\.event_type <> 'dispute_opened'/i);
  assert.match(migration, /on conflict\(order_id\) do nothing/i);
  assert.match(migration, /'case_opened',null,'open'/i);
  assert.match(migration, /where status='disputed'/i);
  assert.match(orderMigration, /values\(p_order_id,p_buyer_id,'dispute_opened','delivered','disputed'/);
});

test('admin dispute review RPC verifies the allowlist and locks the case before decisions', () => {
  assert.match(migration, /create or replace function public\.admin_review_supplier_b2b_dispute/);
  assert.match(migration, /from public\.admin_allowlist where user_id=p_admin_id/);
  assert.match(migration, /for update of review/i);
  for (const decision of ['start_review','resolve_buyer','resolve_supplier','close_no_action']) {
    assert.ok(migration.includes("p_decision='"+decision+"'") || migration.includes("p_decision = '"+decision+"'") || migration.includes("p_decision='"+decision+"'"), 'missing decision '+decision);
  }
  assert.match(migration, /money_transferred',false/);
  assert.match(migration, /refund_issued',false/);
  assert.match(migration, /commission_release',false/);
  assert.match(migration, /'settlement_status','held_dispute'/);
});

test('case decisions are append-only audited and do not alter orders or financial ledger', () => {
  assert.match(migration, /insert into public\.supplier_b2b_dispute_review_events/);
  assert.match(migration, /event_type text not null check/);
  assert.match(migration, /reviewed_by=p_admin_id/);
  assert.doesNotMatch(migration.slice(migration.indexOf('create or replace function public.admin_review_supplier_b2b_dispute'), migration.indexOf('revoke all on function public.admin_review_supplier_b2b_dispute')), /update public[.]supplier_b2b_orders|update public[.]supplier_b2b_commission_ledger|insert into public[.]supplier_b2b_order_payments/i);
});

test('admin dispute API enforces the admin boundary, validates decisions, and calls only the review RPC', () => {
  assert.match(api, /requireAdmin\(req, res\)/);
  assert.match(api, /if \(req\.method === 'GET'\)/);
  assert.match(api, /if \(req\.method !== 'POST'\)/);
  assert.match(api, /DECISIONS\.has\(decision\)/);
  assert.match(api, /p_admin_id: admin\.user\.id/);
  assert.match(api, /admin_review_supplier_b2b_dispute/);
  assert.match(api, /money_moved: false/);
  assert.match(api, /refund_issued: false/);
  assert.match(api, /commission_released: false/);
  assert.doesNotMatch(api, /confirm_supplier_b2b_order_payment|refresh_supplier_b2b_settlement_eligibility|checkout_url|transfer_funds/);
  assert.doesNotMatch(api, /method:\s*'PATCH'|method:\s*'DELETE'/);
});

test('admin queue loads disputed cases and supplies case history, safe participant labels and filters', () => {
  assert.match(api, /supplier_b2b_dispute_reviews\?select=/);
  assert.match(api, /supplier_b2b_dispute_review_events\?select=/);
  assert.match(api, /profiles\?select=id,full_name,email/);
  assert.match(api, /seller_accounts\?select=user_id,business_name/);
  assert.match(api, /REVIEW_STATUSES/);
  assert.match(api, /money_actions_enabled: false/);
});

test('admin B2B order tab includes the review queue and controlled decision buttons', () => {
  for (const value of [
    'B2B dispute review queue','b2b-dispute-list','b2b-dispute-status',
    'data-dispute-action="start_review"','data-dispute-action="resolve_buyer"',
    'data-dispute-action="resolve_supplier"','data-dispute-action="close_no_action"',
    'Dispute review audit history','commission remains held'
  ]) assert.ok(adminPage.includes(value), 'missing admin dispute UI feature: '+value);
  assert.match(adminPage, /loadB2bDisputes\(\)/);
  assert.match(adminPage, /api\/admin\/b2b-disputes/);
  assert.match(adminPage, /b2bOrdersView\(\)/);
});

test('admin dispute endpoint is registered and B2C/participant order APIs stay separate', () => {
  assert.match(server, /'\/api\/admin\/b2b-disputes': '\.\/api\/admin\/b2b-disputes\.js'/);
  assert.match(buyerApi, /buyer_user_id=eq\.' \+/);
  assert.match(supplierApi, /supplier_id=eq\.' \+/);
  assert.match(read('api/orders.js'), /active=eq\.true&select=id,title,category,price,stock,seller_id/);
});

test('admin inline scripts and B2B dispute API parse successfully', () => {
  assert.doesNotThrow(() => new vm.Script(api));
  const scripts = [...adminPage.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)]
    .filter(match => !/\bsrc\s*=/.test(match[1]))
    .map(match => match[2])
    .filter(source => source.trim());
  assert.ok(scripts.length > 0);
  for (const source of scripts) assert.doesNotThrow(() => new vm.Script(source));
});
