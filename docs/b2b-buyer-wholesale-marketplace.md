# Buyer wholesale marketplace (Phase 6)

This phase adds a separate, authenticated buyer surface at `/wholesale.html`. It is not mixed into the existing retail catalogue, retail search or B2C checkout.

## Supplier and product visibility

The buyer catalogue API requires a valid ShopMore session. It only includes suppliers whose verification is `verified`, seller status is `active`, subscription status is `active`, current subscription period has not expired, and selected plan remains active. Product results are limited to supplier listings with status `approved` and positive available stock.

The response contains only buyer-facing supplier information (business name and category), approved listing details, available quantity, MOQ and wholesale quantity tiers. It does not expose contact numbers, business addresses, bank details, identity-document references, verification notes, commission rates or supplier net amounts. Image links are returned only when they use HTTPS.

## Buyer order requests

Buyers can search the supplier directory, filter by category, review quantity-based prices, enter whole-number quantities and send an order request to one supplier at a time. The browser sends only supplier ID, listing IDs, quantities and an optional buyer note to the existing `/api/b2b/orders` endpoint. It does not submit a price, unit total or order total.

The existing database RPC rechecks supplier eligibility, approval status, MOQ and stock and selects the applicable tier under server-side authority. The displayed total is an estimate based on the current saved tiers and is not a guaranteed quote.

Buyer order history is shown separately. Buyers may cancel a request that is still unpaid and in a cancellable state. The page does not provide a payment, refund, wallet or payout action.

## Safety and rollout boundary

- Supplier listings remain in private supplier tables and are not copied into `public.products`.
- Existing retail catalogue and retail checkout filters remain unchanged.
- Order requests do not reserve inventory and do not collect payment.
- Payment verification and supplier payout remain disabled; no gateway is called.
- The page is marked noindex/nofollow during the controlled supplier pilot.
- The API and static page are registered in both the Node server allowlist and Cloudflare Worker asset build.

Phase 6 is delivered as a stacked, unmerged pull request based on Phase 5. It must be merged after PRs #465–#469 in the documented order.
