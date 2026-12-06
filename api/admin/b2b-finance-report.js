'use strict';

const { json, requireAdmin, supa } = require('../_supabase');

const PAGE_SIZE = 500;
const MAX_LEDGER_ROWS = 5000;
const ALLOWED_STATUSES = new Set([
  'awaiting_delivery','dispute_window','eligible_for_review','held_dispute','reversed'
]);
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function queryValue(req, key) {
  if (req.query && req.query[key] !== undefined) return String(req.query[key] || '').trim();
  try { return new URL(req.url, 'https://shopmore.invalid').searchParams.get(key) || ''; }
  catch { return ''; }
}

function dateBoundary(value, endOfDay) {
  if (!value) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new Error('Use YYYY-MM-DD for report dates.');
  const date = new Date(value + (endOfDay ? 'T23:59:59.999Z' : 'T00:00:00.000Z'));
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== value) {
    throw new Error('Enter a valid report date.');
  }
  return date.toISOString();
}

async function fetchPaged(path, maxRows = MAX_LEDGER_ROWS) {
  const rows = [];
  let offset = 0;
  let truncated = false;
  while (offset < maxRows) {
    const response = await supa(path + '&limit=' + PAGE_SIZE + '&offset=' + offset, {}, true);
    if (!response.ok) throw new Error('A B2B finance report data query failed (' + response.status + ').');
    const page = await response.json();
    if (!Array.isArray(page)) throw new Error('A B2B finance report query returned an invalid result.');
    rows.push(...page);
    offset += page.length;
    if (page.length < PAGE_SIZE) break;
    if (offset >= maxRows) {
      const probe = await supa(path + '&limit=1&offset=' + offset, {}, true);
      if (!probe.ok) throw new Error('Could not verify B2B report completeness at the row cap.');
      const probeRows = await probe.json();
      if (!Array.isArray(probeRows)) throw new Error('B2B report completeness check returned an invalid result.');
      truncated = probeRows.length > 0;
    }
  }
  return { rows, truncated };
}

async function fetchByIds(table, select, column, ids) {
  const uniqueIds = [...new Set(ids.map(String))].filter(id => UUID_RE.test(id));
  if (!uniqueIds.length) return [];
  const rows = [];
  for (let index = 0; index < uniqueIds.length; index += 100) {
    const chunk = uniqueIds.slice(index, index + 100);
    const filter = encodeURIComponent('(' + chunk.map(id => '"' + id + '"').join(',') + ')');
    const response = await supa('/rest/v1/' + table + '?select=' + select + '&' + column + '=in.' + filter, {}, true);
    if (!response.ok) throw new Error('A B2B finance report detail query failed (' + response.status + ').');
    const data = await response.json();
    if (!Array.isArray(data)) throw new Error('A B2B finance detail query returned an invalid result.');
    rows.push(...data);
  }
  return rows;
}

function cents(value) {
  const number = Number(value);
  return Number.isFinite(number) ? Math.round(number * 100) : null;
}

function sameMoney(a, b) {
  const left = cents(a), right = cents(b);
  return left !== null && right !== null && left === right;
}

function reconcile(ledger, order, review) {
  const issues = [];
  const gross = cents(ledger.gross_amount);
  const commission = cents(ledger.commission_amount);
  const supplierNet = cents(ledger.supplier_net);
  if (gross === null || commission === null || supplierNet === null) {
    issues.push('One or more monetary amounts are not numeric.');
  } else if (gross !== commission + supplierNet) {
    issues.push('Gross amount does not equal commission plus supplier net.');
  }

  if (!order) {
    issues.push('Linked B2B order is missing.');
  } else {
    if (order.payment_status !== 'paid') issues.push('Order does not have verified paid status.');
    if (ledger.settlement_status === 'eligible_for_review' || (review && review.status === 'approved_for_manual_processing')) {
      if (order.status !== 'delivered') issues.push('Eligible order is not marked delivered.');
      if (order.disputed_at || order.status === 'disputed') issues.push('Order has a dispute marker.');
      if (!ledger.delivered_at || !ledger.eligible_at) issues.push('Delivery or eligibility timestamp is missing.');
      if (ledger.eligible_at && Date.parse(ledger.eligible_at) > Date.now()) issues.push('Seven-day dispute period has not expired.');
    }
    if (ledger.settlement_status === 'held_dispute' && !order.disputed_at && order.status !== 'disputed') {
      issues.push('Commission is held for dispute but the order has no dispute marker.');
    }
    if (order.status === 'disputed' && ledger.settlement_status !== 'held_dispute') {
      issues.push('Disputed order commission is not marked held_dispute.');
    }
  }

  if (review) {
    if (!sameMoney(ledger.gross_amount, review.gross_amount_snapshot) ||
        !sameMoney(ledger.commission_amount, review.commission_amount_snapshot) ||
        !sameMoney(ledger.supplier_net, review.supplier_net_snapshot)) {
      issues.push('Live ledger amounts differ from the settlement review snapshot.');
    }
    if (Date.parse(ledger.eligible_at || '') !== Date.parse(review.eligible_at_snapshot || '')) {
      issues.push('Eligibility timestamp differs from the settlement review snapshot.');
    }
    if (review.status === 'approved_for_manual_processing' &&
        (!review.first_approved_by || !review.second_approved_by ||
         review.first_approved_by === review.second_approved_by ||
         !review.first_approved_at || !review.second_approved_at)) {
      issues.push('Dual-approval record is incomplete or uses the same administrator twice.');
    }
  } else if (ledger.settlement_status === 'eligible_for_review') {
    issues.push('Eligible commission has no settlement review case.');
  }

  return { passed: issues.length === 0, issues };
}

function sumCents(rows, field) {
  return rows.reduce((total, row) => total + (cents(row[field]) || 0), 0);
}

module.exports = async function(req, res) {
  const admin = await requireAdmin(req, res);
  if (!admin) return;
  if (req.method !== 'GET') return json(res, 405, { error: 'Method not allowed' });

  try {
    const fromValue = queryValue(req, 'from');
    const toValue = queryValue(req, 'to');
    const from = dateBoundary(fromValue, false);
    const to = dateBoundary(toValue, true);
    const reportStartedAt = new Date().toISOString();
    if (from && to && Date.parse(from) > Date.parse(to)) {
      return json(res, 400, { error: 'The report start date must be on or before its end date.' });
    }

    const statusValue = queryValue(req, 'status');
    const statuses = statusValue ? statusValue.split(',').map(value => value.trim()).filter(Boolean) : [];
    if (statuses.length > ALLOWED_STATUSES.size || statuses.some(value => !ALLOWED_STATUSES.has(value))) {
      return json(res, 400, { error: 'Choose valid B2B commission ledger statuses.' });
    }

    let ledgerPath = '/rest/v1/supplier_b2b_commission_ledger?select=id,order_id,supplier_id,plan_id,gross_amount,commission_rate,commission_amount,supplier_net,settlement_status,delivered_at,eligible_at,created_at,updated_at';
    if (from) ledgerPath += '&created_at=gte.' + encodeURIComponent(from);
    const effectiveTo = to && Date.parse(to) < Date.parse(reportStartedAt) ? to : reportStartedAt;
    ledgerPath += '&created_at=lte.' + encodeURIComponent(effectiveTo);
    if (statuses.length) ledgerPath += '&settlement_status=in.(' + encodeURIComponent(statuses.map(value => '"' + value + '"').join(',')) + ')';
    ledgerPath += '&order=created_at.asc,id.asc';

    const ledgerResult = await fetchPaged(ledgerPath);
    const ledger = ledgerResult.rows;
    const [orders, suppliers, reviews] = await Promise.all([
      fetchByIds('supplier_b2b_orders',
        'id,status,payment_status,paid_at,delivered_at,disputed_at,dispute_deadline,created_at',
        'id', ledger.map(row => row.order_id)),
      fetchByIds('seller_accounts',
        'user_id,business_name',
        'user_id', ledger.map(row => row.supplier_id)),
      fetchByIds('supplier_b2b_settlement_reviews',
        'id,ledger_id,status,gross_amount_snapshot,commission_amount_snapshot,supplier_net_snapshot,eligible_at_snapshot,first_approved_by,first_approved_at,second_approved_by,second_approved_at,rejected_by,rejected_at,latest_note,created_at,updated_at',
        'ledger_id', ledger.map(row => row.id))
    ]);

    const orderMap = new Map(orders.map(row => [String(row.id), row]));
    const supplierMap = new Map(suppliers.map(row => [String(row.user_id), row]));
    const reviewMap = new Map(reviews.map(row => [String(row.ledger_id), row]));

    const entries = ledger.map(row => {
      const order = orderMap.get(String(row.order_id)) || null;
      const supplier = supplierMap.get(String(row.supplier_id)) || null;
      const review = reviewMap.get(String(row.id)) || null;
      const reconciliation = reconcile(row, order, review);
      const handoffReady = Boolean(
        reconciliation.passed &&
        row.settlement_status === 'eligible_for_review' &&
        order && order.status === 'delivered' && order.payment_status === 'paid' &&
        !order.disputed_at &&
        review && review.status === 'approved_for_manual_processing' &&
        review.first_approved_by && review.second_approved_by &&
        review.first_approved_by !== review.second_approved_by &&
        row.eligible_at && Date.parse(row.eligible_at) <= Date.now()
      );
      return {
        ledger_id: row.id,
        order_id: row.order_id,
        supplier_id: row.supplier_id,
        supplier_name: supplier && supplier.business_name || 'Supplier',
        plan_id: row.plan_id,
        ledger_created_at: row.created_at,
        paid_at: order && order.paid_at || null,
        delivered_at: row.delivered_at || (order && order.delivered_at) || null,
        eligible_at: row.eligible_at,
        ledger_status: row.settlement_status,
        order_status: order && order.status || 'missing',
        payment_status: order && order.payment_status || 'missing',
        gross_amount: row.gross_amount,
        commission_rate: row.commission_rate,
        commission_amount: row.commission_amount,
        supplier_net: row.supplier_net,
        review_id: review && review.id || null,
        review_status: review && review.status || 'not_created',
        first_approved_by: review && review.first_approved_by || null,
        first_approved_at: review && review.first_approved_at || null,
        second_approved_by: review && review.second_approved_by || null,
        second_approved_at: review && review.second_approved_at || null,
        review_note: review && review.latest_note || '',
        reconciliation_passed: reconciliation.passed,
        reconciliation_issues: reconciliation.issues,
        handoff_ready: handoffReady
      };
    });

    const bySupplier = new Map();
    entries.forEach(row => {
      const key = String(row.supplier_id);
      const group = bySupplier.get(key) || {
        supplier_id: row.supplier_id,
        supplier_name: row.supplier_name,
        entry_count: 0,
        order_ids: new Set(),
        gross_cents: 0,
        commission_cents: 0,
        supplier_net_cents: 0,
        exception_count: 0,
        handoff_ready_count: 0,
        handoff_ready_cents: 0
      };
      group.entry_count += 1;
      group.order_ids.add(String(row.order_id));
      group.gross_cents += cents(row.gross_amount) || 0;
      group.commission_cents += cents(row.commission_amount) || 0;
      group.supplier_net_cents += cents(row.supplier_net) || 0;
      if (!row.reconciliation_passed) group.exception_count += 1;
      if (row.handoff_ready) {
        group.handoff_ready_count += 1;
        group.handoff_ready_cents += cents(row.supplier_net) || 0;
      }
      bySupplier.set(key, group);
    });

    const supplierSummary = [...bySupplier.values()].map(group => ({
      supplier_id: group.supplier_id,
      supplier_name: group.supplier_name,
      entry_count: group.entry_count,
      order_count: group.order_ids.size,
      gross_amount: (group.gross_cents / 100).toFixed(2),
      commission_amount: (group.commission_cents / 100).toFixed(2),
      supplier_net: (group.supplier_net_cents / 100).toFixed(2),
      exception_count: group.exception_count,
      handoff_ready_count: group.handoff_ready_count,
      handoff_ready_amount: (group.handoff_ready_cents / 100).toFixed(2)
    })).sort((a, b) => Number(b.supplier_net) - Number(a.supplier_net));

    const statusCounts = {};
    for (const status of ALLOWED_STATUSES) statusCounts[status] = entries.filter(row => row.ledger_status === status).length;
    const reviewCounts = {
      pending_first_approval: entries.filter(row => row.review_status === 'pending_first_approval').length,
      pending_second_approval: entries.filter(row => row.review_status === 'pending_second_approval').length,
      approved_for_manual_processing: entries.filter(row => row.review_status === 'approved_for_manual_processing').length,
      rejected: entries.filter(row => row.review_status === 'rejected').length,
      not_created: entries.filter(row => row.review_status === 'not_created').length
    };
    const exceptions = entries.filter(row => !row.reconciliation_passed);
    const handoffRows = entries.filter(row => row.handoff_ready);

    return json(res, 200, {
      generated_at: reportStartedAt,
      period: { from: fromValue || null, to: toValue || null, as_of: reportStartedAt, basis: 'commission ledger created_at (ledger posting time)' },
      truncated: ledgerResult.truncated,
      maximum_rows: MAX_LEDGER_ROWS,
      summary: {
        entry_count: entries.length,
        order_count: new Set(entries.map(row => String(row.order_id))).size,
        supplier_count: supplierSummary.length,
        gross_amount: (sumCents(entries, 'gross_amount') / 100).toFixed(2),
        commission_amount: (sumCents(entries, 'commission_amount') / 100).toFixed(2),
        supplier_net: (sumCents(entries, 'supplier_net') / 100).toFixed(2),
        exception_count: exceptions.length,
        handoff_ready_count: handoffRows.length,
        handoff_ready_amount: (sumCents(handoffRows, 'supplier_net') / 100).toFixed(2),
        ledger_status_counts: statusCounts,
        review_status_counts: reviewCounts
      },
      suppliers: supplierSummary,
      exceptions: exceptions.slice(0, 250).map(row => ({
        ledger_id: row.ledger_id,
        order_id: row.order_id,
        supplier_name: row.supplier_name,
        ledger_status: row.ledger_status,
        review_status: row.review_status,
        reconciliation_issues: row.reconciliation_issues
      })),
      entries,
      payout_enabled: false,
      bank_details_included: false,
      payment_references_included: false,
      note: ledgerResult.truncated
        ? 'This report reached the ' + MAX_LEDGER_ROWS + ' row cap. It is incomplete; narrow the date range before using it for reconciliation or handoff.'
        : 'Read-only B2B commission report. Handoff-ready rows have two distinct approvals and passed current reconciliation. No funds are transferred, no payout is initiated, and bank/payment references are excluded.'
    });
  } catch (error) {
    console.error('ShopMore B2B finance report failed:', error.message);
    return json(res, 503, { error: error.message || 'B2B finance report is temporarily unavailable.' });
  }
};
