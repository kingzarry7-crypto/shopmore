# Admin B2B order operations (Phase 7)

Phase 7 adds a read-only B2B supplier-order operations view to the existing authenticated ShopMore admin dashboard.

## Scope

The new `/api/admin/b2b-orders` endpoint requires the existing server-side admin allowlist and profile-role check. It accepts only validated order-status and payment-status filters and returns at most the latest 200 matching order records.

For each order, the endpoint joins the minimal buyer display fields (name and email), supplier business name, order items and private B2B order-event history. It includes delivery/dispute dates, carrier/tracking state and recorded dispute/rejection reasons. It does not return payment references, full payment records, bank or identity data, supplier commission rates, supplier net, or settlement ledger contents.

The admin dashboard has a new **B2B order operations** tab with status filters, summary counts, order details and a private audit timeline. The UI contains no mutation actions.

## Operational boundaries

- Read-only: no order state changes, payment confirmation, refunds, inventory edits or supplier payouts.
- Payment verification remains reserved to a future trusted server-side provider integration.
- Settlement ledger and payout-readiness review remain separate from order operations.
- Existing retail orders and retail admin delivery/payment tools are unchanged.
- The new endpoint is not added to the public storefront or buyer APIs.
- No payment provider, transfer, live transaction or deployment is initiated in this phase.

Phase 7 is stacked after PR #470 and must be merged only after the earlier phases in the documented order.
