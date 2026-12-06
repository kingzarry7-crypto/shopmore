'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const rehearsal = require('./fixtures/b2b-pilot-rehearsal');

const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
const orderSql = read('supabase/migrations/20261206150000_supplier_b2b_orders_commissions_settlement.sql');
const disputeSql = read('supabase/migrations/20261206170000_supplier_b2b_admin_dispute_review.sql');
const settlementSql = read('supabase/migrations/20261206180000_supplier_b2b_settlement_reconciliation_approval.sql');
const financeApi = read('api/admin/b2b-finance-report.js');
const disputeApi = read('api/admin/b2b-disputes.js');
const settlementApi = read('api/admin/b2b-settlement-reviews.js');
const notificationHelper = read('api/_b2b-notifications.js');
const retailOrdersApi = read('api/orders.js');

const deliveryTime = '2026-01-01T12:00:00.000Z';
const disputeOpenTime = '2026-01-07T12:00:00.000Z';
const windowExpiredTime = '2026-01-08T12:00:00.000Z';
const firstApprovalTime = '2026-01-08T12:05:00.000Z';
const secondApprovalTime = '2026-01-08T12:10:00.000Z';
const adminOne = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const adminTwo = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

function startDeliveredScenario() {
  const scenario = rehearsal.createScenario();
  rehearsal.assertSupplierCanSell(scenario, deliveryTime);
  rehearsal.assertListingCanBeOrdered(scenario, 2);
  rehearsal.confirmDelivery(scenario, deliveryTime);
  return scenario;
}

function extractFunction(source, name) {
  const marker = 'create or replace function public.' + name;
  const start = source.indexOf(marker);
  assert.notEqual(start, -1, 'missing SQL function ' + name);
  const end = source.indexOf('$$;', start);
  assert.notEqual(end, -1, 'unterminated SQL function ' + name);
  return source.slice(start, end + 3);
}

test('fixture engine is deterministic, isolated, and never calls external services', () => {
  const scenario = rehearsal.createScenario();
  assert.equal(scenario.fixtureOnly, true);
  assert.equal(scenario.moneyMoved, false);
  assert.equal(scenario.refundIssued, false);
  assert.equal(scenario.payoutInitiated, false);
  assert.equal(typeof rehearsal.createScenario, 'function');
  const fixtureSource = read('test/fixtures/b2b-pilot-rehearsal.js');
  assert.doesNotMatch(fixtureSource, /fetch\s*\(|https?:\/\/|require\(['"]\.\.\/_supabase|require\(['"]node:https/);
});

test('supplier and wholesale listing prerequisites are checked before order rehearsal', () => {
  const scenario = rehearsal.createScenario();
  assert.equal(rehearsal.assertSupplierCanSell(scenario, deliveryTime), true);
  assert.equal(rehearsal.assertListingCanBeOrdered(scenario, 2), true);

  scenario.supplier.verificationStatus = 'pending';
  assert.throws(() => rehearsal.assertSupplierCanSell(scenario, deliveryTime), /not eligible/);
  scenario.supplier.verificationStatus = 'verified';
  scenario.supplier.subscriptionExpiresAt = '2025-12-31T23:59:59.000Z';
  assert.throws(() => rehearsal.assertSupplierCanSell(scenario, deliveryTime), /not eligible/);

  scenario.supplier.subscriptionExpiresAt = '2027-01-01T00:00:00.000Z';
  scenario.listing.availableQuantity = 1;
  assert.throws(() => rehearsal.assertListingCanBeOrdered(scenario, 2), /not orderable/);
});

test('delivery starts a seven-day dispute window and does not release the commission', () => {
  const scenario = rehearsal.createScenario();
  const result = rehearsal.confirmDelivery(scenario, deliveryTime);
  assert.equal(result.orderStatus, 'delivered');
  assert.equal(result.settlementStatus, 'dispute_window');
  assert.equal(scenario.order.disputeDeadline, '2026-01-08T12:00:00.000Z');
  assert.equal(scenario.ledger.settlementStatus, 'dispute_window');
  assert.equal(scenario.moneyMoved, false);
  assert.throws(() => rehearsal.confirmDelivery(scenario, deliveryTime), /paid shipment/);
});

test('a dispute opened inside the window moves the commission to held_dispute and creates one case', () => {
  const scenario = startDeliveredScenario();
  const result = rehearsal.openDispute(scenario, 'Goods arrived damaged and unusable', disputeOpenTime);
  assert.equal(result.orderStatus, 'disputed');
  assert.equal(result.settlementStatus, 'held_dispute');
  assert.equal(scenario.disputeReview.status, 'open');
  rehearsal.ensureDisputeReview(scenario, disputeOpenTime);
  assert.equal(scenario.disputeEvents.filter(event => event.type === 'case_opened').length, 1);
  assert.equal(scenario.moneyMoved, false);
});

test('dispute administrator decisions never refund or release a held commission', () => {
  const scenario = startDeliveredScenario();
  rehearsal.openDispute(scenario, 'Items did not match agreed wholesale specification', disputeOpenTime);
  rehearsal.resolveDispute(scenario, 'start_review', adminOne, 'Review started after checking buyer evidence', disputeOpenTime);
  const result = rehearsal.resolveDispute(
    scenario, 'resolve_buyer', adminTwo, 'Buyer claim supported by the submitted evidence', windowExpiredTime
  );
  assert.equal(result.status, 'resolved_buyer');
  assert.equal(result.settlementStatus, 'held_dispute');
  assert.equal(result.moneyTransferred, false);
  assert.equal(result.refundIssued, false);
  assert.equal(result.commissionRelease, false);
  assert.equal(rehearsal.refreshSettlementEligibility(scenario, '2026-02-01T00:00:00.000Z').reason, 'dispute_hold');
  assert.equal(rehearsal.isHandoffReady(scenario, '2026-02-01T00:00:00.000Z'), false);
  assert.equal(scenario.ledger.settlementStatus, 'held_dispute');
});

test('a dispute cannot be opened after the seven-day deadline', () => {
  const scenario = startDeliveredScenario();
  assert.throws(
    () => rehearsal.openDispute(scenario, 'Late dispute outside contractual window', '2026-01-08T12:00:01.000Z'),
    /outside the dispute window/
  );
  assert.equal(scenario.order.status, 'delivered');
  assert.equal(scenario.ledger.settlementStatus, 'dispute_window');
  assert.equal(scenario.disputeReview, null);
});

test('unpaid or unshipped orders cannot be confirmed as delivered', () => {
  const scenario = rehearsal.createScenario();
  scenario.order.paymentStatus = 'pending';
  assert.throws(() => rehearsal.confirmDelivery(scenario, deliveryTime), /verified paid shipment/);
  scenario.order.paymentStatus = 'paid';
  scenario.order.status = 'accepted';
  assert.throws(() => rehearsal.confirmDelivery(scenario, deliveryTime), /verified paid shipment/);
});

test('a clean order becomes eligible only after the dispute window and receives one review case', () => {
  const scenario = startDeliveredScenario();
  const early = rehearsal.refreshSettlementEligibility(scenario, '2026-01-08T11:59:59.999Z');
  assert.equal(early.updated, false);
  assert.equal(scenario.ledger.settlementStatus, 'dispute_window');
  const eligible = rehearsal.refreshSettlementEligibility(scenario, windowExpiredTime);
  assert.equal(eligible.updated, true);
  assert.equal(eligible.settlementStatus, 'eligible_for_review');
  assert.equal(scenario.settlementReview.status, 'pending_first_approval');
  assert.equal(scenario.settlementReview.grossSnapshot, scenario.ledger.grossAmount);
  assert.equal(scenario.settlementEvents.filter(event => event.type === 'review_created').length, 1);
  assert.equal(scenario.moneyMoved, false);
});

test('same administrator cannot provide both settlement approvals', () => {
  const scenario = startDeliveredScenario();
  rehearsal.refreshSettlementEligibility(scenario, windowExpiredTime);
  const first = rehearsal.approveSettlement(scenario, adminOne, 'First administrator approval', firstApprovalTime);
  assert.equal(first.reviewStatus, 'pending_second_approval');
  assert.equal(first.ledgerStatus, 'eligible_for_review');
  assert.throws(
    () => rehearsal.approveSettlement(scenario, adminOne, 'Second approval attempt', secondApprovalTime),
    /different administrator/
  );
  assert.equal(scenario.settlementReview.status, 'pending_second_approval');
  assert.equal(scenario.ledger.settlementStatus, 'eligible_for_review');
});

test('two distinct approvals create manual handoff readiness but never change the ledger or transfer funds', () => {
  const scenario = startDeliveredScenario();
  rehearsal.refreshSettlementEligibility(scenario, windowExpiredTime);
  rehearsal.approveSettlement(scenario, adminOne, 'First administrator approves this case', firstApprovalTime);
  const second = rehearsal.approveSettlement(scenario, adminTwo, 'Second administrator approves this case', secondApprovalTime);
  assert.equal(second.reviewStatus, 'approved_for_manual_processing');
  assert.equal(second.ledgerStatus, 'eligible_for_review');
  assert.equal(second.moneyTransferred, false);
  assert.equal(second.payoutInitiated, false);
  assert.equal(rehearsal.isHandoffReady(scenario, secondApprovalTime), true);
  assert.equal(scenario.ledger.settlementStatus, 'eligible_for_review');
  assert.equal(scenario.moneyMoved, false);
  assert.equal(scenario.payoutInitiated, false);
});

test('changed settlement snapshots block approval and handoff export', () => {
  const scenario = startDeliveredScenario();
  rehearsal.refreshSettlementEligibility(scenario, windowExpiredTime);
  scenario.settlementReview.commissionSnapshot = 4.5;
  assert.throws(
    () => rehearsal.approveSettlement(scenario, adminOne, 'Approve settlement review after changed numbers', firstApprovalTime),
    /figures changed/
  );
  assert.equal(rehearsal.isHandoffReady(scenario, secondApprovalTime), false);
  assert.deepEqual(rehearsal.buildHandoffRows([scenario], secondApprovalTime), []);
});

test('handoff export includes only fully reconciled dual-approved non-disputed fixtures', () => {
  const clean = startDeliveredScenario();
  rehearsal.refreshSettlementEligibility(clean, windowExpiredTime);
  rehearsal.approveSettlement(clean, adminOne, 'First administrator approval', firstApprovalTime);
  rehearsal.approveSettlement(clean, adminTwo, 'Second administrator approval', secondApprovalTime);

  const disputed = startDeliveredScenario();
  rehearsal.openDispute(disputed, 'Dispute fixture remains held and excluded', disputeOpenTime);

  const rows = rehearsal.buildHandoffRows([clean, disputed], secondApprovalTime);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].orderId, clean.order.id);
  assert.equal(rows[0].supplierNet, 190);
  assert.doesNotMatch(JSON.stringify(rows), /bank|accountNumber|paymentReference|providerReference/i);
});

test('production delivery, dispute and expiry SQL matches the rehearsed state transitions', () => {
  const delivery = extractFunction(orderSql, 'confirm_supplier_b2b_delivery');
  const dispute = extractFunction(orderSql, 'open_supplier_b2b_dispute');
  const expiry = extractFunction(orderSql, 'refresh_supplier_b2b_settlement_eligibility');

  assert.match(delivery, /v_order\.status<>'shipped' or v_order\.payment_status<>'paid'/);
  assert.match(delivery, /now\(\)\+interval '7 days'/);
  assert.match(delivery, /settlement_status='dispute_window'/);
  assert.match(dispute, /now\(\)>v_order\.dispute_deadline/);
  assert.match(dispute, /settlement_status='held_dispute'/);
  assert.match(expiry, /ledger\.eligible_at<=coalesce\(p_checked_at,now\(\)\)/);
  assert.match(expiry, /o\.status='delivered' and o\.payment_status='paid'/);
  assert.match(expiry, /o\.disputed_at is null/);
  assert.match(expiry, /'money_transferred',false/);
});

test('dispute event creates one review case and administrative resolution keeps commission held', () => {
  const trigger = extractFunction(disputeSql, 'create_supplier_b2b_dispute_case_from_event');
  const review = extractFunction(disputeSql, 'admin_review_supplier_b2b_dispute');
  assert.match(trigger, /new\.event_type <> 'dispute_opened'/);
  assert.match(trigger, /on conflict\(order_id\) do nothing/);
  assert.match(review, /'money_transferred',false/);
  assert.match(review, /'refund_issued',false/);
  assert.match(review, /'commission_release',false/);
  assert.match(review, /'settlement_status','held_dispute'/);
  assert.doesNotMatch(review, /update public\.supplier_b2b_commission_ledger/i);
});

test('settlement review RPC requires paid delivery, matching snapshots and two distinct administrators', () => {
  const review = extractFunction(settlementSql, 'admin_review_supplier_b2b_settlement');
  assert.match(review, /v_ledger\.settlement_status<>'eligible_for_review'/);
  assert.match(review, /v_order\.status<>'delivered'/);
  assert.match(review, /v_order\.payment_status<>'paid'/);
  assert.match(review, /v_order\.disputed_at is not null/);
  assert.match(review, /Settlement figures changed after the review case was created/);
  assert.match(review, /v_review\.first_approved_by=p_admin_id/);
  assert.match(review, /A different administrator must provide the second approval/);
  assert.doesNotMatch(review, /update public\.supplier_b2b_commission_ledger/i);
});

test('finance handoff and notifications remain scoped without changing retail checkout', () => {
  assert.match(financeApi, /row\.handoff_ready/);
  assert.match(financeApi, /first_approved_by !== review\.second_approved_by/);
  assert.match(financeApi, /bank_details_included: false/);
  assert.match(financeApi, /payment_references_included: false/);
  assert.match(disputeApi, /money_transferred:false|money_transferred: false/);
  assert.match(settlementApi, /money_moved:false|money_moved: false/);
  assert.match(notificationHelper, /recipientRole === 'supplier' \? '\/supplier-orders\.html' : '\/wholesale\.html#orders'/);
  assert.match(retailOrdersApi, /seller_id=is\.null/);
});
