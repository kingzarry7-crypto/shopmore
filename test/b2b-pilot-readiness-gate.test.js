const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');

const api = read('api/admin/b2b-pilot-readiness.js');
const admin = read('admin.html');
const server = read('server.js');
const supplierView = admin.slice(admin.indexOf('function supplierVerificationView()'), admin.indexOf('async function loadSupplierVerification()'));

test('pilot readiness endpoint is admin-only and read-only GET', () => {
  assert.match(api, /requireAdmin\(req, res\)/);
  assert.match(api, /if \(req\.method !== 'GET'\)/);
  assert.doesNotMatch(api, /method:\s*'POST'|method:\s*'PATCH'|method:\s*'DELETE'|\.insert\(|\.update\(|\.delete\(/i);
});

test('readiness audit reads only the B2B control tables and safe columns', () => {
  for (const table of [
    'seller_accounts','supplier_subscription_plans','supplier_product_listings',
    'supplier_wholesale_price_tiers','supplier_b2b_orders',
    'supplier_b2b_commission_ledger','supplier_b2b_dispute_reviews',
    'supplier_b2b_settlement_reviews'
  ]) assert.ok(api.includes('/rest/v1/' + table), 'missing source table: ' + table);
  assert.doesNotMatch(api, /bank_account|account_number|payment_reference|provider_reference/i);
  assert.doesNotMatch(api, /business_name|full_name|email|bank_account_last4/);
});

test('all source scans are paged, bounded and fail closed when truncated', () => {
  assert.match(api, /const PAGE_SIZE = 1000/);
  assert.match(api, /const MAX_ROWS = 5000/);
  assert.match(api, /limit=1&offset=/);
  assert.match(api, /truncatedSources/);
  assert.match(api, /const dataComplete = truncatedSources\.length === 0/);
  assert.match(api, /readiness_status: 'not_verified'/);
});

test('supplier requires manual verification, active subscription, future expiry and a configured active plan', () => {
  assert.match(api, /supplier\.verification_status !== 'verified'/);
  assert.match(api, /supplier\.seller_status !== 'active'/);
  assert.match(api, /supplier\.subscription_status !== 'active'/);
  assert.match(api, /expiry <= now/);
  assert.match(api, /plan\.active === true/);
  assert.match(api, /plan\.commission_rate !== null/);
});

test('approved wholesale listing must pass supplier, stock, MOQ and tier checks', () => {
  assert.match(api, /listing\.status === 'approved'/);
  assert.match(api, /operationalSupplierIds\.has/);
  assert.match(api, /available < minimum/);
  assert.match(api, /tierMinimum/);
  assert.match(api, /Math\.max\(minimum, tierMinimum\) <= available/);
  assert.match(api, /approvedListingsMissingTiers/);
});

test('disputed orders need review cases and disputed commissions must remain held', () => {
  assert.match(api, /order\.status === 'disputed' \|\| Boolean\(order\.disputed_at\)/);
  assert.match(api, /disputedOrdersMissingCase/);
  assert.match(api, /entry\.settlement_status === 'held_dispute'/);
  assert.match(api, /disputed && !\['held_dispute', 'reversed'\]/);
});

test('eligible commission entries need settlement review and approved cases need distinct approvers', () => {
  assert.match(api, /entry\.settlement_status === 'eligible_for_review'/);
  assert.match(api, /eligibleLedgerMissingReview/);
  assert.match(api, /invalidSettlementSnapshots/);
  assert.match(api, /eligible_at_snapshot/);
  assert.match(api, /gross_amount_snapshot/);
  assert.match(api, /review\.first_approved_by !== review\.second_approved_by/);
  assert.match(api, /review\.first_approved_at && review\.second_approved_at/);
  assert.match(api, /entry\.settlement_status !== 'eligible_for_review'/);
});

test('readiness report explicitly keeps payment, refund, transfer and escrow actions disabled', () => {
  assert.match(api, /automatic_payment_verification_enabled: false/);
  assert.match(api, /automatic_supplier_payout_enabled: false/);
  assert.match(api, /refund_actions_enabled: false/);
  assert.match(api, /transfer_actions_enabled: false/);
  assert.match(api, /escrow_enabled: false/);
  assert.match(api, /money_moved: false/);
});

test('admin panel is part of supplier verification view and has no activation control', () => {
  for (const text of [
    'B2B controlled-pilot readiness','b2b-pilot-refresh','b2b-pilot-status',
    'b2b-pilot-checks','b2b-pilot-warnings','Run readiness check'
  ]) assert.ok(supplierView.includes(text), 'missing pilot dashboard UI: ' + text);
  assert.ok(supplierView.includes("Loading settlement reviews…</p></div></section>' +"));
  assert.match(admin, /api\/admin\/b2b-pilot-readiness/);
  assert.match(admin, /loadB2bPilotReadiness\(\)/);
  assert.doesNotMatch(supplierView, /Activate pilot|Enable payments|Start payouts/i);
});

test('route and JavaScript syntax are valid without changing retail order routes', () => {
  assert.match(server, /'\/api\/admin\/b2b-pilot-readiness': '\.\/api\/admin\/b2b-pilot-readiness\.js'/);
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
