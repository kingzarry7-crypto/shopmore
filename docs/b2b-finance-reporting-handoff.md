# B2B Finance Reporting and Manual Handoff

Phase 11 adds an admin-only, read-only financial report over the existing B2B commission ledger, order status, supplier display names and two-person settlement review records. No schema migration is needed.

## Reporting period

The period filters apply to `supplier_b2b_commission_ledger.created_at`, which is the ledger posting timestamp for a verified paid-order commission. The UI defaults to the most recent 30 calendar days. The API accepts optional `from` and `to` dates in `YYYY-MM-DD` format and validates the range.

## Report contents

- Gross sales value, ShopMore commission and supplier net.
- Entry and distinct order counts.
- Per-supplier rollups.
- Counts by ledger and review status.
- Reconciliation exceptions such as arithmetic mismatch, missing linked order, payment/delivery state mismatch, dispute-hold mismatch, expired-window mismatch, missing review case, changed snapshots, or incomplete dual approval.
- Handoff-ready rows that still satisfy current eligibility, paid delivery, no dispute, matching live financial snapshots and two approvals from different administrators.

## Handoff file

The full report CSV contains each ledger line and its current reconciliation outcome. A separate approved handoff CSV contains only rows marked `handoff_ready`.

Both exports deliberately omit bank details and payment/provider references. Supplier name, supplier ID, order ID, ledger ID, totals, commission, net, status, eligibility and approver audit fields are included to support a separate manual process.

The approved handoff file is not a payment instruction. This phase does not:
- create or change settlement ledger states;
- issue refunds;
- initiate any payment, transfer, escrow or supplier payout;
- store bank instructions or payout references;
- change the retail orders or checkout workflow.

## Completeness and safety cap

The report reads paged results in stable `created_at, id` order, up to 5,000 ledger rows, with an `as_of` timestamp fixed at report start so new ledger entries cannot shift later pages. At the row cap, a one-row probe distinguishes exactly 5,000 complete entries from a report with additional rows. If more rows exist, the API returns `truncated=true` and the UI blocks CSV exports. Narrow the report period and rerun it before relying on the report for reconciliation or handoff.

All data reads use the server-side service-role key behind the existing admin email allowlist; the browser only receives the selected report fields. The settlement review migration explicitly grants its private review tables to `service_role` while revoking access from `public`, `anon` and `authenticated`, so the report does not depend on automatic Data API exposure of new tables.

## Pilot checks

1. Run the report for a known 30-day window and compare supplier totals with the private B2B commission ledger.
2. Confirm gross = ShopMore commission + supplier net for every ledger line.
3. Open a dispute and confirm its commission is excluded from handoff-ready rows.
4. Resolve a dispute through the review queue; confirm the commission remains held and absent from handoff-ready rows.
5. Complete two approvals with different administrators for an eligible paid and delivered order; confirm it appears in the approved handoff CSV.
6. Attempt to approve the same review twice with the same administrator; confirm the second approval remains blocked.
7. Confirm bank data, payment references and retail order rows do not appear in either export.
8. Narrow a range beyond the row cap and verify complete export is re-enabled only after `truncated=false`.
