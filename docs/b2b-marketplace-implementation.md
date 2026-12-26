# ShopMore B2B Marketplace — staged implementation

## Product decision

ShopMore will remain a hybrid marketplace:
- ShopMore continues selling its own retail products.
- External suppliers can apply to sell after manual ShopMore approval.
- Consumers can buy normally; business buyers can access wholesale quantities and quote workflows.
- Revenue is earned through supplier subscriptions and commissions on eligible completed supplier orders.

## Confirmed launch controls

- Supplier verification: manual review by ShopMore administrators.
- Supplier settlement: only after delivery confirmation and the configured dispute period, using a payment-provider-supported delayed settlement/transfer arrangement. Do not describe ordinary split settlement as escrow.
- Launch: controlled pilot with a small number of verified suppliers.
- Development safety: test/sandbox credentials only. No live charges, subscriptions, refunds, transfers or payouts during implementation and QA.
- CI/deploy: GitHub Actions triggers the ShopMore Buildkite pipeline. Buildkite runs validation and PostgreSQL integration on pull requests and main; Cloudflare deployment is restricted to successful main builds and targets the production `shopmore` Worker. Do not use CircleCI or Vercel for ShopMore validation or deployment.

## Existing repository findings

The main branch already contains an older seller-marketplace database migration and commission/subscription tables. However:
- Seller pages and seller API routes are deliberately absent.
- Public product catalogue and customer checkout deliberately exclude seller-owned products.
- Existing seller payment records are tied to a legacy Flutterwave subscription flow.
- The existing commission trigger records commissions when an order becomes paid, not when delivery and the dispute window are complete.

Do not simply re-enable the legacy seller feature. Preserve the current B2C protections and replace unsafe assumptions in separate reviewed steps.

## Planned small PRs

1. **Foundation and manual verification gate** — add explicit verification states, private audit events, and a database guard that prevents subscription payment from approving a supplier. Keep seller routes, listing and checkout disabled.
2. **Admin verification workflow** — private document/provider references, admin queue, approve/reject/request-more-information actions, bank-change re-review and immutable audit trail.
3. **Supplier onboarding and subscription plans** — supplier application/dashboard, plan catalogue, sandbox billing adapter, signed/idempotent webhook handling, cancellation and renewal state. Subscription activation must not bypass manual verification.
4. **Supplier catalogue and moderation** — seller-owned products, moderation, inventory ownership and wholesale price tiers; server-authoritative pricing and minimum quantities.
5. **Orders, commission and settlement ledger** — split customer carts into seller-specific fulfilment records; calculate commissions idempotently; make funds eligible only after confirmed delivery plus dispute window. No automatic payout until provider capabilities and legal/payment flow are validated.
6. **Disputes, fraud controls and controlled pilot** — buyer reports, delivery evidence, risk flags, payout holds, supplier limits, refund/dispute workflow and admin audit views.
7. **B2B buyer experience and AI** — business accounts, bulk cart, quotes, invoices and verified-supplier recommendations in the AI assistant.

## Non-negotiable safeguards

- Never trust browser-submitted price, commission, seller identity, payment status or delivery status.
- Verify payment webhooks cryptographically and process them idempotently.
- Keep raw identity documents and full bank details out of ordinary application tables; use approved verification-provider references and private storage.
- Separate subscription payments from customer order payments.
- Never release funds based only on a payment-success callback.
- Keep ShopMore-owned inventory and supplier inventory distinguishable.
- Keep seller routes and checkout disabled until all prerequisite PRs and tests pass.
- No live payment or payout tests.
