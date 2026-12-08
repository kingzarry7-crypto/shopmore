const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');

const api = read('api/admin/b2b-finance-report.js');
const admin = read('admin.html');
const supplierView = admin.slice(admin.indexOf('function supplierVerificationView()'), admin.indexOf('async function loadSupplierVerification()'));
const server = read('server.js');
const settlementApi = read('api/admin/supplier-settlements.js');
const settlementReviewApi = read('api/admin/b2b-settlement-reviews.js');
const ledgerMigration = read('supabase/migrations/20261206141323_supplier_b2b_orders_commissions_settlement.sql');
const approvalMigration = read('supabase/migrations/20261206141326_supplier_b2b_settlement_reconciliation_approval.sql');

test('B2B finance report is admin-only and GET-only', () => {
  assert.match(api, /requireAdmin\(req, res\)/);
  assert.match(api, /if \(req\.method !== 'GET'\)/);
  assert.match(api, /dateBoundary\(fromValue, false\)/);
  assert.match(api, /dateBoundary\(toValue, true\)/);
  assert.match(api, /start date must be on or before its end date/);
  assert.match(api, /ALLOWED_STATUSES/);
});

test('report queries include only finance-safe B2B fields and exclude bank/payment references', () => {
  assert.match(api, /supplier_b2b_commission_ledger\?select=id,order_id,supplier_id,plan_id,gross_amount,commission_rate,commission_amount,supplier_net/);
  assert.ok(api.includes("fetchByIds('supplier_b2b_orders'"));
  assert.match(api, /'id,status,payment_status,paid_at,delivered_at,disputed_at,dispute_deadline,created_at'/);
  assert.ok(api.includes("fetchByIds('seller_accounts'"));
  assert.match(api, /supplier_b2b_settlement_reviews/);
  assert.doesNotMatch(api, /select=[^'\`]*(?:bank_account|account_number|payment_reference|provider_reference)/i);
  assert.match(api, /bank_details_included: false/);
  assert.match(api, /payment_references_included: false/);
});

test('ledger pagination is stable, bounded and marks capped reports incomplete', () => {
  assert.match(api, /const PAGE_SIZE = 500/);
  assert.match(api, /const MAX_LEDGER_ROWS = 5000/);
  assert.match(api, /order=created_at\.asc,id\.asc/);
  assert.match(api, /&limit=' \+ PAGE_SIZE \+ '&offset=' \+ offset/);
  assert.ok(admin.includes("if (data.truncated) return msg"));
});

test('reconciliation uses cent arithmetic and checks paid delivery, dispute and eligibility conditions', () => {
  assert.match(api, /Math\.round\(number \* 100\)/);
  assert.match(api, /gross !== commission \+ supplierNet/);
  assert.match(api, /order\.payment_status !== 'paid'/);
  assert.match(api, /order\.status !== 'delivered'/);
  assert.match(api, /order\.disputed_at \|\| order\.status === 'disputed'/);
  assert.match(api, /Date\.parse\(ledger\.eligible_at\) > Date\.now\(\)/);
  assert.match(api, /Live ledger amounts differ from the settlement review snapshot/);
});

test('handoff-ready flag requires two distinct approvals and a current reconciliation pass', () => {
  assert.match(api, /reconciliation\.passed/);
  assert.match(api, /row\.settlement_status === 'eligible_for_review'/);
  assert.match(api, /review\.status === 'approved_for_manual_processing'/);
  assert.match(api, /review\.first_approved_by !== review\.second_approved_by/);
  assert.match(api, /order\.status === 'delivered' && order\.payment_status === 'paid'/);
  assert.match(api, /Date\.parse\(row\.eligible_at\) <= Date\.now\(\)/);
});

test('finance totals are aggregated per supplier and include explicit exception summaries', () => {
  assert.match(api, /supplierSummary/);
  assert.match(api, /gross_amount:/);
  assert.match(api, /commission_amount:/);
  assert.match(api, /supplier_net:/);
  assert.match(api, /exception_count:/);
  assert.match(api, /handoff_ready_count:/);
  assert.match(api, /ledger_status_counts:/);
  assert.match(api, /review_status_counts:/);
});

test('report route is registered and existing commission/payout services remain read-only', () => {
  assert.match(server, /'\/api\/admin\/b2b-finance-report': '\.\/api\/admin\/b2b-finance-report\.js'/);
  assert.match(settlementApi, /if \(req\.method !== 'GET'\)/);
  assert.match(settlementApi, /payout_enabled:false/);
  assert.doesNotMatch(api, /method:\s*'POST'|method:\s*'PATCH'|method:\s*'DELETE'|fetch\(.*(?:flutterwave|opay|palmpay)/i);
  assert.match(ledgerMigration, /settlement_status in \('awaiting_delivery','dispute_window','eligible_for_review','held_dispute','reversed'\)/);
  assert.match(approvalMigration, /money_transferred',false/);
  assert.match(approvalMigration, /grant all on public\.supplier_b2b_settlement_reviews, public\.supplier_b2b_settlement_review_events\s+to service_role/i);
  assert.match(approvalMigration, /revoke all on public\.supplier_b2b_settlement_reviews, public\.supplier_b2b_settlement_review_events\s+from public, anon, authenticated/i);
  assert.doesNotMatch(settlementReviewApi, /transfer_funds|bank_account/);
});

test('admin dashboard exposes period filters, supplier rollups, exceptions and separate safe CSV exports', () => {
  for (const feature of [
    'B2B finance report & manual handoff register',
    'b2b-finance-from','b2b-finance-to','b2b-finance-suppliers',
    'b2b-finance-exceptions-list','Export full finance CSV',
    'Export approved handoff CSV','shopmore-b2b-approved-manual-handoff.csv',
    'shopmore-b2b-finance-report.csv','The handoff CSV is a reconciliation document only'
  ]) assert.ok(admin.includes(feature), 'missing report UI feature: '+feature);
  assert.match(admin, /loadB2bFinanceReport\(\)/);
  assert.match(admin, /exportB2bFinanceCsv\(true\)/);
  assert.match(admin, /data\.entries\.filter\(row => row\.handoff_ready\)/);
  assert.ok(supplierView.includes("Loading settlement reviews…</p></div></section>' +"));
  assert.ok(!supplierView.includes("Loading settlement reviews…</p></div></section>'; +"));
  assert.ok(supplierView.includes("B2B finance report & manual handoff register"));
});

test('report UI disables export when the API indicates the 5,000-row cap was reached', () => {
  assert.match(api, /maximum_rows: MAX_LEDGER_ROWS/);
  assert.match(api, /This report reached the .* row cap/);
  assert.match(admin, /if \(data\.truncated\) return msg/);
});

test('report API and admin inline scripts parse without altering the retail order API', () => {
  assert.doesNotThrow(() => new vm.Script(api));
  assert.doesNotThrow(() => new vm.Script(server));
  const scripts = [...admin.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)]
    .filter(match => !/\bsrc\s*=/.test(match[1]))
    .map(match => match[2])
    .filter(source => source.trim());
  assert.ok(scripts.length > 0);
  for (const source of scripts) assert.doesNotThrow(() => new vm.Script(source));
  assert.match(read('api/orders.js'), /active=eq\.true&select=id,title,category,price,stock,seller_id/);
});
