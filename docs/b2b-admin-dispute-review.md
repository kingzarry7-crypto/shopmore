# B2B Administrative Dispute Review

This phase adds a private manual review queue for B2B disputes created by the existing buyer dispute workflow.

## Case lifecycle

- When an order event is recorded as `dispute_opened`, a database trigger creates one review case and an initial audit event.
- Existing disputed orders are backfilled when this migration is applied.
- An administrator may start review, resolve the case for the buyer, resolve it for the supplier, or close it without action.
- Final decisions require an administrative note and cannot be changed through this endpoint after closure.
- Every transition records the administrator, prior status, next status, note and timestamp.
- The admin endpoint requires the existing server-side administrator check; the database RPC independently checks the admin allowlist.

## Financial boundary

The queue is for case review and recording an outcome only. A decision does not:
- issue a refund or reverse a payment;
- release or transfer a supplier's money;
- release the commission ledger hold;
- change order payment status, stock, shipment or delivery state.

Commission entries remain `held_dispute` after any decision and require a separate manual settlement review. This is intentionally not escrow and not an automatic payout flow.

## Access

Review and review-event tables have RLS enabled, all direct access is revoked from public, anonymous and authenticated roles, and the service role owns access. The admin API returns case statements and audit notes only to authorized administrators.

## Pilot checks

1. Open a dispute through the buyer's wholesale order page.
2. Confirm that one case appears in the B2B dispute review queue.
3. Start review with an admin note and verify that the action appears in the audit history.
4. Resolve for buyer, resolve for supplier, or close without action using a separate test case for each outcome.
5. Verify that the review status and note are preserved after refresh.
6. Verify that commission remains `held_dispute` and that order payment, payment references, stock, refund state and supplier payouts are unchanged.
