# B2B supplier orders, commissions and settlement readiness

## Separate B2B order flow
Wholesale requests use `supplier_b2b_orders` and `supplier_b2b_order_items`, not ShopMore's existing retail `orders` or `order_items` tables. The buyer API accepts supplier listing IDs and quantities only. PostgreSQL verifies that:
- The supplier is manually verified, active and currently subscribed.
- Each listing belongs to that supplier and is approved.
- Every requested quantity meets its MOQ and current available stock.
- Unit prices are selected from the highest applicable wholesale quantity tier.

The buyer cannot submit a unit price or total. A request is created in `requested` state. It does not reserve stock and does not collect payment.

The buyer-facing B2B product catalogue and order-request screen are not included in this phase; the authenticated buyer order API is prepared for that later interface.\n\n## Supplier order handling
Suppliers can accept or reject unpaid requests. Processing and dispatch are blocked until a trusted server-side payment-verification integration has recorded the exact full order amount. Dispatch requires courier and tracking details. Buyers confirm delivery; suppliers cannot confirm receipt on the buyer's behalf.

## Payment and commissions
There is deliberately no B2B payment initiation or payment-verification endpoint in this phase. The service-role-only `confirm_supplier_b2b_order_payment` database function is a future integration boundary; it must only be called after a payment provider has independently verified the payment.

Once that trusted function is called:
- It validates exact amount, currency, provider and unique payment reference.
- It re-checks supplier verification and subscription.
- It rechecks and deducts available supplier listing stock atomically.
- It snapshots the commission rate from the supplier's selected active plan.
- It creates one commission-ledger entry per order line.

Enterprise suppliers without a configured commission rate cannot have payments confirmed until their commercial terms are recorded. No global 5% fallback is used.

## Delivery, disputes and settlement readiness
Buyer delivery confirmation starts a seven-day dispute window. Commission-ledger entries move from `awaiting_delivery` to `dispute_window`. A buyer dispute opened during that window moves the order to `disputed` and ledger entries to `held_dispute`.

After the full seven days, a service-role database function may mark undisputed delivered entries `eligible_for_review`. This means manual settlement review only. It does not mean the funds are escrowed, transferred, or paid. There is no payout API, bank transfer, wallet movement or automated settlement in this phase.

## Access controls
All B2B financial tables have RLS enabled and deny direct public/anonymous/authenticated table access. The Node APIs enforce buyer/supplier sessions or the ShopMore admin allowlist and use service-role access server-side. Order workflow and settlement status changes are recorded in a private event/ledger model.

## Files
- `api/b2b/orders.js`: authenticated buyer order requests, read and permitted buyer actions.
- `api/supplier/orders.js`: supplier order queue, accept/reject, processing and dispatch.
- `api/admin/supplier-settlements.js`: admin read-only commission ledger and eligibility refresh.
- `supplier-orders.html`: responsive supplier order workspace.
- `supabase/migrations/20261206150000_supplier_b2b_orders_commissions_settlement.sql`: B2B order records, trusted payment boundary, plan commission ledger, delivery/dispute and eligibility functions.
