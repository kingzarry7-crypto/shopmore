'use strict';

const DAY_MS = 24 * 60 * 60 * 1000;

function plusDays(value, days) {
  return new Date(Date.parse(value) + days * DAY_MS).toISOString();
}

function createScenario() {
  const startedAt = '2026-01-01T12:00:00.000Z';
  const supplierId = '11111111-1111-4111-8111-111111111111';
  const buyerId = '22222222-2222-4222-8222-222222222222';
  const orderId = '33333333-3333-4333-8333-333333333333';
  const ledgerId = '44444444-4444-4444-8444-444444444444';

  return {
    fixtureOnly: true,
    generatedAt: startedAt,
    supplier: {
      id: supplierId,
      verificationStatus: 'verified',
      sellerStatus: 'active',
      subscriptionStatus: 'active',
      subscriptionExpiresAt: '2027-01-01T00:00:00.000Z',
      selectedPlanId: 'starter'
    },
    plan: { id: 'starter', active: true, commissionRate: 0.05 },
    listing: {
      id: '55555555-5555-4555-8555-555555555555',
      supplierId,
      status: 'approved',
      availableQuantity: 10,
      minimumOrderQuantity: 2,
      wholesaleTiers: [{ minimumQuantity: 2, unitPrice: 100 }]
    },
    order: {
      id: orderId,
      buyerId,
      supplierId,
      status: 'shipped',
      paymentStatus: 'paid',
      subtotal: 200,
      deliveredAt: null,
      disputeDeadline: null,
      disputedAt: null
    },
    ledger: {
      id: ledgerId,
      orderId,
      supplierId,
      grossAmount: 200,
      commissionAmount: 10,
      supplierNet: 190,
      settlementStatus: 'awaiting_delivery',
      deliveredAt: null,
      eligibleAt: null
    },
    disputeReview: null,
    settlementReview: null,
    orderEvents: [],
    disputeEvents: [],
    settlementEvents: [],
    moneyMoved: false,
    refundIssued: false,
    payoutInitiated: false
  };
}

function assertSupplierCanSell(scenario, at) {
  const supplier = scenario.supplier;
  const expiry = Date.parse(supplier.subscriptionExpiresAt || '');
  if (supplier.verificationStatus !== 'verified' ||
      supplier.sellerStatus !== 'active' ||
      supplier.subscriptionStatus !== 'active' ||
      !Number.isFinite(expiry) || expiry <= Date.parse(at) ||
      !scenario.plan || !scenario.plan.active ||
      !Number.isFinite(Number(scenario.plan.commissionRate))) {
    throw new Error('Supplier is not eligible for B2B selling.');
  }
  return true;
}

function assertListingCanBeOrdered(scenario, quantity) {
  const listing = scenario.listing;
  if (listing.status !== 'approved' ||
      listing.availableQuantity < quantity ||
      quantity < listing.minimumOrderQuantity ||
      !listing.wholesaleTiers.some(tier =>
        Number(tier.unitPrice) > 0 && quantity >= listing.minimumOrderQuantity &&
        quantity >= Number(tier.minimumQuantity))) {
    throw new Error('Wholesale listing is not orderable.');
  }
  return true;
}

function confirmDelivery(scenario, at) {
  const order = scenario.order;
  const ledger = scenario.ledger;
  if (order.status !== 'shipped' || order.paymentStatus !== 'paid') {
    throw new Error('Only a verified paid shipment can be confirmed as delivered.');
  }
  if (ledger.settlementStatus !== 'awaiting_delivery') {
    throw new Error('Commission ledger is not awaiting delivery.');
  }
  order.status = 'delivered';
  order.deliveredAt = at;
  order.disputeDeadline = plusDays(at, 7);
  ledger.settlementStatus = 'dispute_window';
  ledger.deliveredAt = at;
  ledger.eligibleAt = order.disputeDeadline;
  scenario.orderEvents.push({
    type: 'delivery_confirmed',
    from: 'shipped',
    to: 'delivered',
    at
  });
  scenario.settlementEvents.push({
    type: 'dispute_window_started',
    from: 'awaiting_delivery',
    to: 'dispute_window',
    at
  });
  return { orderStatus: order.status, settlementStatus: ledger.settlementStatus };
}

function ensureDisputeReview(scenario, at) {
  if (scenario.disputeReview) return scenario.disputeReview;
  scenario.disputeReview = {
    id: '66666666-6666-4666-8666-666666666666',
    orderId: scenario.order.id,
    status: 'open',
    createdAt: at,
    resolutionNote: ''
  };
  scenario.disputeEvents.push({ type: 'case_opened', at });
  return scenario.disputeReview;
}

function openDispute(scenario, reason, at) {
  const order = scenario.order;
  if (String(reason || '').trim().length < 10 || String(reason).trim().length > 1000) {
    throw new Error('Dispute reason must contain 10 to 1,000 characters.');
  }
  if (order.status !== 'delivered' || !order.disputeDeadline ||
      Date.parse(at) > Date.parse(order.disputeDeadline)) {
    throw new Error('The order is outside the dispute window.');
  }
  if (order.disputedAt) throw new Error('A dispute has already been opened for this order.');

  order.status = 'disputed';
  order.disputedAt = at;
  scenario.ledger.settlementStatus = 'held_dispute';
  scenario.orderEvents.push({ type: 'dispute_opened', at, reason: String(reason).trim() });
  scenario.settlementEvents.push({
    type: 'dispute_opened',
    from: 'dispute_window',
    to: 'held_dispute',
    at
  });
  ensureDisputeReview(scenario, at);
  return { orderStatus: order.status, settlementStatus: scenario.ledger.settlementStatus };
}

function resolveDispute(scenario, decision, adminId, note, at) {
  const review = scenario.disputeReview;
  if (!review || !['open', 'under_review'].includes(review.status)) {
    throw new Error('An open B2B dispute review was not found.');
  }
  if (!adminId || String(note || '').trim().length < 5 ||
      String(note).trim().length > 2000) {
    throw new Error('A valid administrator and review note are required.');
  }
  const transitions = {
    start_review: ['under_review', 'review_started'],
    resolve_buyer: ['resolved_buyer', 'resolved_buyer'],
    resolve_supplier: ['resolved_supplier', 'resolved_supplier'],
    close_no_action: ['closed_no_action', 'closed_no_action']
  };
  if (!transitions[decision]) throw new Error('Invalid dispute review decision.');
  const [status, event] = transitions[decision];
  if (decision === 'start_review' && review.status !== 'open') {
    throw new Error('Only new disputes can start review.');
  }
  review.status = status;
  review.resolutionNote = String(note).trim();
  review.reviewedBy = adminId;
  review.reviewedAt = at;
  scenario.disputeEvents.push({ type: event, from: 'open', to: status, adminId, at });
  return {
    status,
    settlementStatus: scenario.ledger.settlementStatus,
    moneyTransferred: false,
    refundIssued: false,
    commissionRelease: false
  };
}

function refreshSettlementEligibility(scenario, checkedAt) {
  const { order, ledger } = scenario;
  if (order.status === 'disputed' || order.disputedAt ||
      ledger.settlementStatus === 'held_dispute') {
    return { updated: false, reason: 'dispute_hold', moneyTransferred: false };
  }
  if (ledger.settlementStatus !== 'dispute_window' ||
      order.status !== 'delivered' || order.paymentStatus !== 'paid' ||
      !ledger.eligibleAt || Date.parse(ledger.eligibleAt) > Date.parse(checkedAt)) {
    return { updated: false, reason: 'not_eligible', moneyTransferred: false };
  }
  if (Math.round(ledger.commissionAmount * 100) +
      Math.round(ledger.supplierNet * 100) !==
      Math.round(ledger.grossAmount * 100)) {
    return { updated: false, reason: 'arithmetic_mismatch', moneyTransferred: false };
  }
  ledger.settlementStatus = 'eligible_for_review';
  if (!scenario.settlementReview) {
    scenario.settlementReview = {
      id: '77777777-7777-4777-8777-777777777777',
      ledgerId: ledger.id,
      orderId: order.id,
      status: 'pending_first_approval',
      grossSnapshot: ledger.grossAmount,
      commissionSnapshot: ledger.commissionAmount,
      supplierNetSnapshot: ledger.supplierNet,
      eligibleAtSnapshot: ledger.eligibleAt,
      firstApprovedBy: null,
      firstApprovedAt: null,
      secondApprovedBy: null,
      secondApprovedAt: null
    };
    scenario.settlementEvents.push({
      type: 'review_created',
      to: 'pending_first_approval',
      at: checkedAt
    });
  }
  return { updated: true, settlementStatus: ledger.settlementStatus, moneyTransferred: false };
}

function validateSettlementReview(scenario, at) {
  const { order, ledger, settlementReview: review } = scenario;
  if (!review) throw new Error('Settlement review not found.');
  if (ledger.settlementStatus !== 'eligible_for_review' ||
      order.status !== 'delivered' || order.paymentStatus !== 'paid' ||
      order.disputedAt || !ledger.eligibleAt ||
      Date.parse(ledger.eligibleAt) > Date.parse(at) ||
      !ledger.deliveredAt) {
    throw new Error('Settlement eligibility or reconciliation checks no longer pass.');
  }
  const same = (a, b) => Math.round(Number(a) * 100) === Math.round(Number(b) * 100);
  if (!same(ledger.grossAmount, review.grossSnapshot) ||
      !same(ledger.commissionAmount, review.commissionSnapshot) ||
      !same(ledger.supplierNet, review.supplierNetSnapshot) ||
      Date.parse(ledger.eligibleAt) !== Date.parse(review.eligibleAtSnapshot)) {
    throw new Error('Settlement figures changed after the review case was created.');
  }
  if (Math.round(ledger.commissionAmount * 100) +
      Math.round(ledger.supplierNet * 100) !== Math.round(ledger.grossAmount * 100)) {
    throw new Error('Settlement arithmetic does not reconcile.');
  }
}

function approveSettlement(scenario, adminId, note, at) {
  const review = scenario.settlementReview;
  if (!review || !['pending_first_approval', 'pending_second_approval'].includes(review.status)) {
    throw new Error('This settlement review is already closed or missing.');
  }
  if (!adminId || String(note || '').trim().length < 5 ||
      String(note).trim().length > 2000) {
    throw new Error('A valid administrator and review note are required.');
  }
  validateSettlementReview(scenario, at);

  if (review.status === 'pending_first_approval') {
    review.status = 'pending_second_approval';
    review.firstApprovedBy = adminId;
    review.firstApprovedAt = at;
    scenario.settlementEvents.push({ type: 'first_approved', adminId, at });
  } else {
    if (review.firstApprovedBy === adminId) {
      throw new Error('A different administrator must provide the second approval.');
    }
    review.status = 'approved_for_manual_processing';
    review.secondApprovedBy = adminId;
    review.secondApprovedAt = at;
    scenario.settlementEvents.push({ type: 'dual_approved', adminId, at });
  }
  return {
    reviewStatus: review.status,
    ledgerStatus: scenario.ledger.settlementStatus,
    moneyTransferred: false,
    payoutInitiated: false
  };
}

function isHandoffReady(scenario, at) {
  const { order, ledger, settlementReview: review } = scenario;
  if (!review || review.status !== 'approved_for_manual_processing') return false;
  try {
    validateSettlementReview(scenario, at);
  } catch {
    return false;
  }
  return Boolean(
    order.status === 'delivered' &&
    order.paymentStatus === 'paid' &&
    !order.disputedAt &&
    review.firstApprovedBy &&
    review.secondApprovedBy &&
    review.firstApprovedBy !== review.secondApprovedBy &&
    review.firstApprovedAt &&
    review.secondApprovedAt &&
    ledger.settlementStatus === 'eligible_for_review' &&
    scenario.moneyMoved === false &&
    scenario.payoutInitiated === false
  );
}

function buildHandoffRows(scenarios, at) {
  return scenarios.filter(scenario => isHandoffReady(scenario, at)).map(scenario => ({
    orderId: scenario.order.id,
    ledgerId: scenario.ledger.id,
    supplierId: scenario.supplier.id,
    grossAmount: scenario.ledger.grossAmount,
    commissionAmount: scenario.ledger.commissionAmount,
    supplierNet: scenario.ledger.supplierNet,
    reviewStatus: scenario.settlementReview.status,
    firstApprovedBy: scenario.settlementReview.firstApprovedBy,
    secondApprovedBy: scenario.settlementReview.secondApprovedBy
  }));
}

module.exports = {
  createScenario,
  assertSupplierCanSell,
  assertListingCanBeOrdered,
  confirmDelivery,
  ensureDisputeReview,
  openDispute,
  resolveDispute,
  refreshSettlementEligibility,
  approveSettlement,
  isHandoffReady,
  buildHandoffRows,
  plusDays
};
