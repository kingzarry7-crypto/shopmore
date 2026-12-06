const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');

const migration = read('supabase/migrations/20261206180000_supplier_b2b_settlement_reconciliation_approval.sql');
const api = read('api/admin/b2b-settlement-reviews.js');
const admin = read('admin.html');
const server = read('server.js');
const ledgerMigration = read('supabase/migrations/20261206150000_supplier_b2b_orders_commissions_settlement.sql');
const disputeMigration = read('supabase/migrations/20261206170000_supplier_b2b_admin_dispute_review.sql');

test('settlement review and event tables are private service-role-only audit records', () => {
  assert.match(migration, /create table if not exists public\.supplier_b2b_settlement_reviews/);
  assert.match(migration, /create table if not exists public\.supplier_b2b_settlement_review_events/);
  assert.match(migration, /ledger_id uuid not null unique references public\.supplier_b2b_commission_ledger/);
  assert.match(migration, /alter table public\.supplier_b2b_settlement_reviews enable row level security/);
  assert.match(migration, /alter table public\.supplier_b2b_settlement_review_events enable row level security/);
  assert.match(migration, /revoke all on public\.supplier_b2b_settlement_reviews, public\.supplier_b2b_settlement_review_events\s+from public, anon, authenticated/i);
  assert.match(migration, /grant all on public\.supplier_b2b_settlement_reviews, public\.supplier_b2b_settlement_review_events\s+to service_role/i);
});

test('eligible ledger entries automatically create one case with frozen reconciliation figures', () => {
  assert.match(migration, /after insert or update of settlement_status on public\.supplier_b2b_commission_ledger/i);
  assert.match(migration, /new\.settlement_status <> 'eligible_for_review'/);
  assert.match(migration, /on conflict\(ledger_id\) do nothing/i);
  assert.match(migration, /new\\.gross_amount,\\s*new\\.commission_amount,\\s*new\\.supplier_net,\\s*new\\.eligible_at/);
  assert.match(migration, /where settlement_status='eligible_for_review'/);
  assert.match(migration, /'review_created',null,'pending_first_approval'/);
});

test('approval RPC enforces the allowlist, locks records, checks order eligibility and requires two distinct admins', () => {
  assert.match(migration, /create or replace function public\.admin_review_supplier_b2b_settlement/);
  assert.match(migration, /from public\.admin_allowlist where user_id=p_admin_id/);
  assert.match(migration, /for update/);
  assert.match(migration, /v_ledger\.settlement_status<>'eligible_for_review'/);
  assert.match(migration, /v_order\.status<>'delivered'/);
  assert.match(migration, /v_order\.payment_status<>'paid'/);
  assert.match(migration, /v_order\.disputed_at is not null/);
  assert.match(migration, /v_ledger\.eligible_at>now\(\)/);
  assert.match(migration, /v_ledger\.commission_amount\+v_ledger\.supplier_net<>v_ledger\.gross_amount/);
  assert.match(migration, /v_ledger\.gross_amount is distinct from v_review\.gross_amount_snapshot/);
  assert.match(migration, /v_review\.first_approved_by=p_admin_id/);
  assert.match(migration, /A different administrator must provide the second approval/);
});

test('dual approval and rejection are audited without changing the ledger, order, payment or payout state', () => {
  const fn = migration.slice(
    migration.indexOf('create or replace function public.admin_review_supplier_b2b_settlement'),
    migration.indexOf('revoke all on function public.admin_review_supplier_b2b_settlement')
  );
  assert.match(fn, /insert into public\.supplier_b2b_settlement_review_events/);
  assert.match(fn, /'first_approved'/);
  assert.match(fn, /'dual_approved'/);
  assert.match(fn, /'rejected'/);
  assert.match(fn, /'ledger_status_unchanged',true/);
  assert.match(fn, /'money_transferred',false/);
  assert.match(fn, /'payout_initiated',false/);
  assert.doesNotMatch(fn, /update public[.]supplier_b2b_commission_ledger|update public[.]supplier_b2b_orders|insert into public[.]supplier_b2b_order_payments|transfer_funds/i);
});

test('settlement review API is admin-only, validates actions and returns a live reconciliation result', () => {
  assert.match(api, /requireAdmin\(req, res\)/);
  assert.match(api, /admin\.user\.id/);
  assert.match(api, /admin_review_supplier_b2b_settlement/);
  assert.match(api, /ledger\.settlement_status !== 'eligible_for_review'/);
  assert.match(api, /order\.status !== 'delivered' \|\| order\.payment_status !== 'paid'/);
  assert.match(api, /commission_amount.*supplier_net/);
  assert.match(api, /review\.gross_amount_snapshot/);
  assert.match(api, /first_approved_by === review\.second_approved_by/);
  assert.match(api, /money_moved: false/);
  assert.match(api, /payout_initiated: false/);
  assert.doesNotMatch(api, /confirm_supplier_b2b_order_payment|refresh_supplier_b2b_settlement_eligibility|settlement_reference|bank_account/);
});

test('admin UI provides filtered dual-approval review and CSV audit export without payout controls', () => {
  for (const feature of [
    'B2B settlement reconciliation & dual approval',
    'b2b-settlement-review-list',
    'pending_first_approval',
    'pending_second_approval',
    'approved_for_manual_processing',
    'Record first approval',
    'Record second approval',
    'different administrator',
    'exportB2bSettlementReviews',
    'shopmore-b2b-settlement-review-audit.csv',
    'No supplier payout was initiated'
  ]) assert.ok(admin.includes(feature), 'missing admin settlement feature '+feature);
  assert.match(admin, /api\/admin\/b2b-settlement-reviews/);
  assert.match(admin, /loadB2bSettlementReviews\(\)/);
});

test('admin API route is registered and original settlement ledger remains read-only', () => {
  assert.match(server, /'\/api\/admin\/b2b-settlement-reviews': '\.\/api\/admin\/b2b-settlement-reviews\.js'/);
  const oldLedger = read('api/admin/supplier-settlements.js');
  assert.match(oldLedger, /if \(req\.method !== 'GET'\)/);
  assert.match(oldLedger, /payout_enabled:false/);
  assert.match(ledgerMigration, /settlement_status in \('awaiting_delivery','dispute_window','eligible_for_review','held_dispute','reversed'\)/);
  assert.match(disputeMigration, /settlement_status='held_dispute'/);
});

test('settlement review API and all admin inline scripts parse successfully', () => {
  assert.doesNotThrow(() => new vm.Script(api));
  assert.doesNotThrow(() => new vm.Script(server));
  const scripts = [...admin.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)]
    .filter(match => !/\bsrc\s*=/.test(match[1]))
    .map(match => match[2])
    .filter(source => source.trim());
  assert.ok(scripts.length > 0);
  for (const source of scripts) assert.doesNotThrow(() => new vm.Script(source));
});
