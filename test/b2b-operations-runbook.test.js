'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
const runbook = read('docs/b2b-operational-launch-runbook.md');
const admin = read('admin.html');
const supplierVerification = read('api/admin/supplier-verification.js');
const supplierListings = read('api/admin/supplier-listings.js');
const b2bOrders = read('api/admin/b2b-orders.js');
const disputes = read('api/admin/b2b-disputes.js');
const settlement = read('api/admin/b2b-settlement-reviews.js');
const finance = read('api/admin/b2b-finance-report.js');
const readiness = read('api/admin/b2b-pilot-readiness.js');
const settlementSql = read('supabase/migrations/20261206141326_supplier_b2b_settlement_reconciliation_approval.sql');
const b2bOrdersSql = read('supabase/migrations/20261206141323_supplier_b2b_orders_commissions_settlement.sql');
const retailOrders = read('api/orders.js');

test('runbook defines real supplier verification and private listing moderation steps', () => {
  assert.match(runbook, /Manual supplier verification/i);
  assert.match(runbook, /active subscription/i);
  assert.match(runbook, /CAC registration/i);
  assert.match(runbook, /Wholesale listing moderation/i);
  assert.match(runbook, /private B2B catalogue/i);
  assert.match(admin, /Review business applications manually/);
  assert.match(admin, /Supplier product moderation/);
  assert.match(supplierVerification, /needs_information/);
  assert.match(supplierVerification, /verification_status/);
  assert.match(supplierListings, /price_tiers/);
  assert.match(supplierListings, /needs_information/);
});

test('order monitoring stays read-only and payment and payout actions stay disabled', () => {
  assert.match(runbook, /read-only/i);
  assert.match(runbook, /at most 200 recent orders/i);
  assert.match(runbook, /payment verification is a separate/i);
  assert.match(b2bOrders, /req\.method !== 'GET'/);
  assert.match(b2bOrders, /payment_actions_enabled: false/);
  assert.match(b2bOrders, /payout_actions_enabled: false/);
});

test('dispute review records operational decisions without financial actions', () => {
  assert.match(runbook, /Dispute handling/i);
  assert.match(runbook, /held_dispute/);
  assert.match(runbook, /not a refund or financial transfer/i);
  assert.match(disputes, /money_actions_enabled: false/);
  assert.match(disputes, /money_moved: false/);
  assert.match(disputes, /commission_released: false/);
  assert.match(disputes, /admin_review_supplier_b2b_dispute/);
});

test('settlement requires current reconciliation and two distinct administrator approvals', () => {
  assert.match(runbook, /two different administrator accounts/i);
  assert.match(runbook, /approved_for_manual_processing/);
  assert.match(runbook, /does not change the commission ledger or send money/i);
  assert.match(settlementSql, /first_approved_by<>second_approved_by/i);
  assert.match(settlement, /ledger_status_changed: false/);
  assert.match(settlement, /payout_enabled: false/);
  assert.match(settlement, /different administrator/i);
});

test('finance and readiness reports stay read-only, bounded and non-activating', () => {
  assert.match(runbook, /5,000-row cap/);
  assert.match(runbook, /readiness diagnostic/i);
  assert.match(runbook, /does not add a global B2B kill switch/i);
  assert.match(finance, /req\.method !== 'GET'/);
  assert.match(finance, /bank_details_included: false/);
  assert.match(finance, /payment_references_included: false/);
  assert.match(readiness, /req\.method !== 'GET'/);
  assert.match(readiness, /MAX_ROWS = 5000/);
});

test('B2B order storage remains separate from the retail order flow', () => {
  assert.match(runbook, /separate from the existing ShopMore retail catalogue/i);
  assert.match(b2bOrdersSql, /create table if not exists public\.supplier_b2b_orders/i);
  assert.doesNotMatch(b2bOrdersSql, /create table if not exists public\.orders\s*\(/i);
  assert.match(retailOrders, /active=eq\.true&select=id,title,category,price,stock,seller_id/);
});
