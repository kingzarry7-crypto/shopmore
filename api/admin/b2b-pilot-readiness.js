'use strict';

const { json, requireAdmin, supa } = require('../_supabase');

const PAGE_SIZE = 1000;
const MAX_ROWS = 5000;

function groupCount(rows, field) {
  return rows.reduce((counts, row) => {
    const key = String(row[field] || 'unknown');
    counts[key] = (counts[key] || 0) + 1;
    return counts;
  }, {});
}

function addCheck(checks, key, label, passed, detail) {
  checks.push({
    key,
    label,
    status: passed ? 'pass' : 'blocked',
    detail: String(detail || '')
  });
}

async function readRows(path, orderField, maxRows = MAX_ROWS) {
  const rows = [];
  let offset = 0;
  let truncated = false;
  const order = '&order=' + orderField + '.asc';

  while (offset < maxRows) {
    const limit = Math.min(PAGE_SIZE, maxRows - offset);
    const response = await supa(path + order + '&limit=' + limit + '&offset=' + offset, {}, true);
    if (!response.ok) throw new Error('A B2B pilot readiness source query failed (' + response.status + ').');
    const page = await response.json();
    if (!Array.isArray(page)) throw new Error('A B2B pilot readiness source returned an invalid result.');
    rows.push(...page);
    offset += page.length;
    if (page.length < limit) break;

    if (offset >= maxRows) {
      const probe = await supa(path + order + '&limit=1&offset=' + offset, {}, true);
      if (!probe.ok) throw new Error('Could not verify pilot readiness source completeness.');
      const probeRows = await probe.json();
      if (!Array.isArray(probeRows)) throw new Error('Pilot readiness completeness check returned an invalid result.');
      truncated = probeRows.length > 0;
    }
  }

  return { rows, truncated };
}

function isOperationalSupplier(supplier, planMap, now) {
  if (!supplier || supplier.verification_status !== 'verified' ||
      supplier.seller_status !== 'active' || supplier.subscription_status !== 'active') return false;
  const expiry = Date.parse(supplier.current_period_end || '');
  if (!Number.isFinite(expiry) || expiry <= now) return false;
  const plan = planMap.get(String(supplier.selected_plan_id || ''));
  return Boolean(plan && plan.active === true && plan.commission_rate !== null && plan.commission_rate !== undefined);
}

function centsMatch(left, right) {
  const a = Math.round(Number(left) * 100);
  const b = Math.round(Number(right) * 100);
  return Number.isFinite(a) && Number.isFinite(b) && a === b;
}

function moneyArithmeticMatches(row) {
  const gross = Math.round(Number(row.gross_amount) * 100);
  const commission = Math.round(Number(row.commission_amount) * 100);
  const net = Math.round(Number(row.supplier_net) * 100);
  return Number.isFinite(gross) && Number.isFinite(commission) &&
    Number.isFinite(net) && gross === commission + net;
}

module.exports = async function(req, res) {
  const admin = await requireAdmin(req, res);
  if (!admin) return;
  if (req.method !== 'GET') return json(res, 405, { error: 'Method not allowed' });

  const generatedAt = new Date();
  const now = generatedAt.getTime();

  try {
    const [supplierResult, planResult, listingResult, tierResult, orderResult,
      ledgerResult, disputeResult, settlementReviewResult] = await Promise.all([
      readRows('/rest/v1/seller_accounts?select=user_id,verification_status,seller_status,subscription_status,current_period_end,selected_plan_id', 'user_id'),
      readRows('/rest/v1/supplier_subscription_plans?select=id,active,commission_rate', 'id', 500),
      readRows('/rest/v1/supplier_product_listings?select=id,supplier_id,status,minimum_order_quantity,available_quantity', 'id'),
      readRows('/rest/v1/supplier_wholesale_price_tiers?select=id,listing_id,minimum_quantity,unit_price', 'id'),
      readRows('/rest/v1/supplier_b2b_orders?select=id,status,payment_status,disputed_at', 'id'),
      readRows('/rest/v1/supplier_b2b_commission_ledger?select=id,order_id,supplier_id,settlement_status,gross_amount,commission_amount,supplier_net,eligible_at', 'id'),
      readRows('/rest/v1/supplier_b2b_dispute_reviews?select=id,order_id,status', 'id'),
      readRows('/rest/v1/supplier_b2b_settlement_reviews?select=id,ledger_id,status,first_approved_by,first_approved_at,second_approved_by,second_approved_at', 'id')
    ]);

    const sources = {
      suppliers: supplierResult,
      plans: planResult,
      listings: listingResult,
      price_tiers: tierResult,
      orders: orderResult,
      commission_ledger: ledgerResult,
      dispute_reviews: disputeResult,
      settlement_reviews: settlementReviewResult
    };
    const truncatedSources = Object.entries(sources)
      .filter(([, result]) => result.truncated)
      .map(([name]) => name);

    const suppliers = supplierResult.rows;
    const plans = planResult.rows;
    const listings = listingResult.rows;
    const tiers = tierResult.rows;
    const orders = orderResult.rows;
    const ledger = ledgerResult.rows;
    const disputeReviews = disputeResult.rows;
    const settlementReviews = settlementReviewResult.rows;

    const planMap = new Map(plans.map(plan => [String(plan.id), plan]));
    const supplierMap = new Map(suppliers.map(supplier => [String(supplier.user_id), supplier]));
    const orderMap = new Map(orders.map(order => [String(order.id), order]));
    const ledgerMap = new Map(ledger.map(entry => [String(entry.id), entry]));
    const tierMap = new Map();
    tiers.forEach(tier => {
      const list = tierMap.get(String(tier.listing_id)) || [];
      list.push(tier);
      tierMap.set(String(tier.listing_id), list);
    });

    const activePlans = plans.filter(plan => plan.active === true);
    const operationalSupplierIds = new Set(suppliers
      .filter(supplier => isOperationalSupplier(supplier, planMap, now))
      .map(supplier => String(supplier.user_id)));

    const approvedListings = listings.filter(listing => listing.status === 'approved');
    const approvedListingsMissingTiers = approvedListings.filter(listing =>
      !(tierMap.get(String(listing.id)) || []).length
    );
    const approvedListingsWithInactiveSupplier = approvedListings.filter(listing =>
      !operationalSupplierIds.has(String(listing.supplier_id))
    );
    const purchasableListings = approvedListings.filter(listing => {
      if (!operationalSupplierIds.has(String(listing.supplier_id))) return false;
      const minimum = Math.max(1, Number(listing.minimum_order_quantity) || 1);
      const available = Math.max(0, Number(listing.available_quantity) || 0);
      if (available < minimum) return false;
      return (tierMap.get(String(listing.id)) || []).some(tier => {
        const tierMinimum = Math.max(1, Number(tier.minimum_quantity) || 1);
        const price = Number(tier.unit_price);
        return Number.isFinite(price) && price > 0 && Math.max(minimum, tierMinimum) <= available;
      });
    });

    const disputedOrders = orders.filter(order =>
      order.status === 'disputed' || Boolean(order.disputed_at)
    );
    const disputeOrderIds = new Set(disputeReviews.map(review => String(review.order_id)));
    const disputedOrdersMissingCase = disputedOrders.filter(order =>
      !disputeOrderIds.has(String(order.id))
    );

    const settlementReviewByLedger = new Map(settlementReviews.map(review =>
      [String(review.ledger_id), review]
    ));
    const eligibleLedger = ledger.filter(entry =>
      entry.settlement_status === 'eligible_for_review'
    );
    const eligibleLedgerMissingReview = eligibleLedger.filter(entry =>
      !settlementReviewByLedger.has(String(entry.id))
    );
    let disputeHoldMismatches = 0;
    ledger.forEach(entry => {
      const order = orderMap.get(String(entry.order_id));
      if (!order) {
        disputeHoldMismatches += 1;
        return;
      }
      const disputed = order.status === 'disputed' || Boolean(order.disputed_at);
      if (entry.settlement_status === 'held_dispute' && !disputed) disputeHoldMismatches += 1;
      if (disputed && !['held_dispute', 'reversed'].includes(entry.settlement_status)) disputeHoldMismatches += 1;
      if (!moneyArithmeticMatches(entry)) disputeHoldMismatches += 1;
    });

    let invalidDualApprovals = 0;
    let invalidSettlementSnapshots = 0;
    settlementReviews.forEach(review => {
      const entry = ledgerMap.get(String(review.ledger_id));
      if (!entry ||
          !centsMatch(review.gross_amount_snapshot, entry.gross_amount) ||
          !centsMatch(review.commission_amount_snapshot, entry.commission_amount) ||
          !centsMatch(review.supplier_net_snapshot, entry.supplier_net) ||
          !centsMatch(review.commission_amount_snapshot, Number(review.gross_amount_snapshot) - Number(review.supplier_net_snapshot)) ||
          Date.parse(review.eligible_at_snapshot || '') !== Date.parse(entry.eligible_at || '')) {
        invalidSettlementSnapshots += 1;
      }
      if (review.status === 'approved_for_manual_processing') {
        const validApprovers = Boolean(
          review.first_approved_by && review.second_approved_by &&
          review.first_approved_by !== review.second_approved_by &&
          review.first_approved_at && review.second_approved_at
        );
        if (!validApprovers || !entry || entry.settlement_status !== 'eligible_for_review') {
          invalidDualApprovals += 1;
        }
      }
    });

    const unresolvedDisputes = disputeReviews.filter(review =>
      ['open', 'under_review'].includes(review.status)
    ).length;
    const suppliersByVerification = groupCount(suppliers, 'verification_status');
    const suppliersBySubscription = groupCount(suppliers, 'subscription_status');
    const listingsByStatus = groupCount(listings, 'status');
    const ordersByStatus = groupCount(orders, 'status');
    const ledgerByStatus = groupCount(ledger, 'settlement_status');
    const reviewsByStatus = groupCount(settlementReviews, 'status');

    const checks = [];
    const dataComplete = truncatedSources.length === 0;
    addCheck(checks, 'source_completeness', 'Readiness source data complete', dataComplete,
      dataComplete
        ? 'All required B2B sources were read within their 5,000-row safety limits.'
        : 'At least one source exceeded its 5,000-row safety limit: ' + truncatedSources.join(', ') + '. The gate is fail-closed.');

    addCheck(checks, 'active_subscription_plans', 'Active supplier plans available',
      activePlans.length > 0,
      activePlans.length + ' active plan(s) found.');
    addCheck(checks, 'operational_suppliers', 'Verified suppliers with active subscriptions',
      operationalSupplierIds.size > 0,
      operationalSupplierIds.size + ' supplier(s) currently pass verification, subscription expiry and active-plan checks.');
    addCheck(checks, 'sellable_wholesale_listings', 'Approved wholesale listings can be ordered',
      purchasableListings.length > 0,
      purchasableListings.length + ' approved listing(s) pass supplier, stock, minimum-quantity and wholesale-tier checks.');
    addCheck(checks, 'listing_price_tiers', 'Approved listings have wholesale price tiers',
      approvedListingsMissingTiers.length === 0 && approvedListingsWithInactiveSupplier.length === 0,
      approvedListingsMissingTiers.length + ' approved listing(s) have no price tiers; ' +
      approvedListingsWithInactiveSupplier.length + ' approved listing(s) belong to inactive or unverified suppliers.');

    addCheck(checks, 'dispute_review_coverage', 'Every disputed order has an admin review case',
      disputedOrdersMissingCase.length === 0,
      disputedOrdersMissingCase.length + ' disputed order(s) are missing their review case.');
    addCheck(checks, 'dispute_ledger_holds', 'Disputed commissions remain held',
      disputeHoldMismatches === 0,
      disputeHoldMismatches + ' commission/order dispute or amount-arithmetic mismatch(es) found.');
    addCheck(checks, 'settlement_review_coverage', 'Every eligible commission has a valid settlement review snapshot',
      eligibleLedgerMissingReview.length === 0 && invalidSettlementSnapshots === 0,
      eligibleLedgerMissingReview.length + ' eligible ledger entry/entries are missing a review case; ' +
      invalidSettlementSnapshots + ' review snapshot(s) do not match the live commission ledger.');
    addCheck(checks, 'dual_approval_integrity', 'Manual handoff approvals use two different administrators',
      invalidDualApprovals === 0,
      invalidDualApprovals + ' dual-approved review record(s) failed approver, timestamp or ledger-state checks.');

    const blockers = checks.filter(check => check.status === 'blocked');
    const warnings = [];
    if (!orders.length) warnings.push('No B2B orders exist yet; lifecycle checks currently have no order activity to validate.');
    if (!ledger.length) warnings.push('No B2B commission ledger entries exist yet; settlement controls are structurally present but have no financial activity to reconcile.');
    if (unresolvedDisputes > 0) warnings.push(unresolvedDisputes + ' dispute review case(s) remain open or under review.');
    const pendingSuppliers = (suppliersByVerification.pending || 0) +
      (suppliersByVerification.under_review || 0) +
      (suppliersByVerification.needs_information || 0);
    if (pendingSuppliers > 0) warnings.push(pendingSuppliers + ' supplier application(s) still require manual verification review.');

    return json(res, 200, {
      generated_at: generatedAt.toISOString(),
      controlled_pilot_ready: blockers.length === 0,
      readiness_status: blockers.length === 0 ? 'ready_for_controlled_pilot' : 'blocked',
      checks,
      blockers,
      warnings,
      summary: {
        supplier_count: suppliers.length,
        verified_supplier_count: suppliers.filter(row => row.verification_status === 'verified').length,
        operational_supplier_count: operationalSupplierIds.size,
        active_plan_count: activePlans.length,
        listing_count: listings.length,
        approved_listing_count: approvedListings.length,
        purchasable_listing_count: purchasableListings.length,
        approved_listings_missing_tiers: approvedListingsMissingTiers.length,
        approved_listings_with_inactive_supplier: approvedListingsWithInactiveSupplier.length,
        order_count: orders.length,
        disputed_order_count: disputedOrders.length,
        disputed_orders_missing_review: disputedOrdersMissingCase.length,
        open_dispute_review_count: unresolvedDisputes,
        commission_ledger_count: ledger.length,
        eligible_commission_count: eligibleLedger.length,
        held_dispute_commission_count: ledger.filter(row => row.settlement_status === 'held_dispute').length,
        dispute_hold_mismatches: disputeHoldMismatches,
        eligible_commissions_missing_review: eligibleLedgerMissingReview.length,
        settlement_review_count: settlementReviews.length,
        invalid_dual_approval_count: invalidDualApprovals,
        invalid_settlement_snapshot_count: invalidSettlementSnapshots,
        suppliers_by_verification_status: suppliersByVerification,
        suppliers_by_subscription_status: suppliersBySubscription,
        listings_by_status: listingsByStatus,
        orders_by_status: ordersByStatus,
        ledger_by_status: ledgerByStatus,
        settlement_reviews_by_status: reviewsByStatus
      },
      source_row_counts: Object.fromEntries(Object.entries(sources).map(([name, result]) =>
        [name, result.rows.length]
      )),
      source_truncated: truncatedSources,
      payment_verification_mode: 'manual_review_required',
      automatic_payment_verification_enabled: false,
      automatic_supplier_payout_enabled: false,
      refund_actions_enabled: false,
      transfer_actions_enabled: false,
      escrow_enabled: false,
      money_moved: false,
      note: 'This is a read-only pilot-readiness report, not an activation switch. Payment verification remains a separate manual control. This endpoint cannot collect payments, issue refunds, change orders, release commissions or transfer supplier funds.'
    });
  } catch (error) {
    console.error('ShopMore B2B pilot readiness check failed:', error.message);
    return json(res, 503, {
      error: error.message || 'B2B pilot readiness could not be verified.',
      controlled_pilot_ready: false,
      readiness_status: 'not_verified',
      money_moved: false
    });
  }
};
