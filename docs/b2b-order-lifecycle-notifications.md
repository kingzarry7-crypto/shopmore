# B2B Order Lifecycle and Notifications

This phase adds buyer-facing delivery confirmation, the seven-day dispute action, supplier dispute visibility, order event timelines, and opt-in web-push notifications.

## Buyer workflow

- A buyer can confirm receipt only after a paid order has been marked shipped by its supplier.
- Confirmation records the delivery event and starts the existing seven-day dispute period.
- While that period remains open, the buyer can submit a dispute reason (10–1,000 characters).
- The database remains authoritative for order state and deadline checks; the browser only hides actions that are not currently available.
- Buyers may still cancel an eligible unpaid request.

## Supplier workflow

- Suppliers receive updates when buyers request, cancel, confirm delivery, or dispute an order.
- Suppliers see the private order event timeline, delivery deadline, and buyer dispute description.
- Suppliers continue to accept/reject, process, and dispatch according to the existing order rules. Dispatch still requires a future trusted payment verification state.

## Push notifications

- Uses the existing ShopMore Web Push subscription table and VAPID-backed delivery helper.
- Notifications are sent only to the other participant on that specific order.
- Push remains opt-in and depends on the user's device subscription and configured VAPID keys.
- Push messages contain generic status text, not buyer contact details, bank details, payment references, commission amounts, or dispute evidence.
- A push delivery error never reverses or blocks a successful order-state database transition.
- Tapping a buyer notification opens the wholesale orders section; tapping a supplier notification opens the supplier order workspace.

## Payment and settlement boundary

This phase does not add checkout, payment initiation, payment verification, refunds, escrow, transfers, or payouts. Payment status can only change through the separately controlled trusted verification boundary already defined for a future integration. The existing retail order and checkout paths remain separate.

## Manual pilot checks

1. Register buyer and supplier browser push subscriptions separately from Account → Inbox.
2. Submit a wholesale request and confirm the supplier's device receives a generic request alert.
3. Accept or reject the request and confirm the buyer receives a status alert.
4. Once a trusted payment test fixture marks an order paid, dispatch it from the supplier workspace.
5. Confirm the buyer sees courier and tracking details and can confirm receipt.
6. Confirm the supplier receives a delivery confirmation alert and sees the seven-day deadline.
7. Open a dispute within the deadline and confirm the supplier sees the reason and a dispute alert.
8. Confirm no push delivery failure changes the order status, and no real payment or payout is attempted.
