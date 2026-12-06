# B2B OPay payments — controlled integration

This integration is separate from ShopMore retail checkout. It supports only:
- OPay collection for accepted B2B wholesale orders.
- OPay collection for fixed-price monthly supplier subscriptions.
- Server-side OPay payment-status cross-checking before a B2B order or subscription is marked paid.

It does **not** initiate supplier payouts, transfers, refunds, escrow, split settlement or retail payments.

## Required configuration

New B2B OPay payment creation is disabled unless `B2B_OPAY_ENABLED=true`. Keep it `false` by default. After separate sandbox credentials and staging endpoints are installed, set it to `true` only for a controlled sandbox rehearsal. Turn it back to `false` when the rehearsal is complete. Existing signed callbacks, authenticated status checks and expired-session cleanup continue to reconcile already-created sessions while the separate B2B credentials remain configured. Do not remove those credentials until all sandbox QR sessions are terminal and their callbacks have been reconciled. Never run sandbox tests with live credentials or production endpoints.

Set these as private Railway service variables on the ShopMore backend (never in browser code or Git):

| Variable | Sandbox value / purpose |
| --- | --- |
| `B2B_OPAY_ENABLED` | `false` until sandbox verification is complete |
| `B2B_OPAY_PRIVATE_KEY` | OPay sandbox private key |
| `B2B_OPAY_MERCHANT_ID` | OPay sandbox merchant ID |
| `B2B_OPAY_CREATE_URL` | `https://testapi.opaycheckout.com/api/v1/international/payment/create` |
| `B2B_OPAY_STATUS_URL` | `https://testapi.opaycheckout.com/api/v1/international/cashier/status` |
| `B2B_OPAY_COUNTRY` | `NG` |
| `B2B_OPAY_MINOR_UNIT` | `100` (NGN amount conversion used by the current ShopMore OPay integration) |
| `B2B_OPAY_PAY_METHOD` | `OpayWalletNgQR` (the currently supported ShopMore B2B method) |
| `B2B_OPAY_EXPIRE_MINUTES` | `30` (ShopMore QR lifetime for accepted wholesale orders and supplier subscription invoices, clamped to 5–60 minutes; not sent as an OPay Wallet API field) |

The B2B integration intentionally does not fall back to the retail `OPAY_*` credentials or endpoints. A sandbox merchant key must be explicitly configured. The create endpoint uses OPay Wallet Payment (`/api/v1/international/payment/create`) and only the documented request fields: NGN amount, callback URL, country, `OpayWalletNgQR`, product name and unique reference. ShopMore does not add Cashier-only fields such as `returnUrl`, `userInfo` or `expireAt` to this Wallet request.

Configure the OPay sandbox webhook/callback destination as:

`https://shopmore.best/api/b2b/opay/callback`

The API supplies this callback URL with each Wallet Payment request. ShopMore uses a fixed `https://shopmore.best` public origin rather than trusting the incoming Host header. The signed payment-close URL is derived from the configured create host at `/api/v1/international/payment/close`; no additional environment variable is needed. Confirm the callback, status-query and close operations are enabled for the sandbox merchant before testing.

## Payment safety

1. The buyer cannot submit the amount, price, supplier identity or payment status. The server reads the accepted B2B order total or selected subscription plan from Supabase.
2. A B2B order must be accepted before OPay checkout can be created.
3. Payment references are reserved against the specific B2B order or subscription invoice. OPay's returned reference and order number are checked; the QR session is stored privately so a page refresh resumes the existing session instead of creating a duplicate payment.
4. The callback signature is checked using OPay's documented SHA3-512 callback format.
5. The server independently queries OPay's payment-status API using the merchant reference alone (OPay accepts either `reference` or `orderNo`, not both), verifies the response reference and stored OPay order number, then checks SUCCESS, NGN and exact amount before applying payment. The signed OPay callback `timestamp` is used as the transaction time for delayed callback application. The status API's `createTime` is only session-creation time and is never treated as payment time. Status-only reconciliation uses server verification time and is still subject to the invoice expiry check.
6. Before a wholesale order QR is replaced, or a subscription invoice is expired or a supplier changes plans, ShopMore queries OPay and calls the signed `/api/v1/international/payment/close` operation for any unpaid QR session. The existing Railway backend cleanup loop also checks expired wholesale-order QR sessions and subscription invoices every 10 minutes, while open payment pages check status during polling. ShopMore makes an order payable again only after OPay reports a terminal closed/failed/not-found state. If OPay reports SUCCESS, ShopMore applies or flags the verified payment instead of replacing it; if the provider cannot confirm the outcome, retries and plan changes are blocked.
7. The database RPC applies B2B order payment and commission ledger rows atomically; duplicate references are rejected/idempotent.
8. Subscription activation updates only subscription dates/status. It does not approve supplier verification or reactivate a suspended supplier.
9. The order and subscription records are private service-role-only tables/APIs. The retail `orders` and `order_items` tables are not used.

## Sandbox acceptance checklist

- [ ] Keep `B2B_OPAY_ENABLED=false` while entering the separate sandbox credentials and staging endpoints above.
- [ ] Confirm the callback destination in the OPay sandbox dashboard.
- [ ] Run the B2B focused test suite and CircleCI validation before enabling the sandbox checkout.
- [ ] Set `B2B_OPAY_ENABLED=true` only for the controlled sandbox rehearsal with sandbox credentials and staging endpoints.
- [ ] Create a sandbox supplier subscription payment and verify the exact NGN amount.
- [ ] Allow an unpaid subscription QR to expire; confirm OPay closes it before ShopMore expires the invoice and that a new invoice can then be created.
- [ ] Replay the same callback and confirm it does not extend the subscription twice.
- [ ] Create a sandbox B2B order, have the supplier accept it, and verify the exact order amount.
- [ ] Allow an unpaid wholesale-order QR to expire; confirm OPay closes it and the buyer can safely retry without a duplicate live QR.
- [ ] Replay the same callback and confirm there is only one payment row and one set of commission ledger entries.
- [ ] Turn `B2B_OPAY_ENABLED` back to `false` while a sandbox session is outstanding; verify status checks, signed callbacks and cleanup still reconcile it, then confirm no new session can be created.
- [ ] Simulate a payment callback delivered after invoice expiry with a signed transaction timestamp before expiry, then after expiry; only the before-expiry payment may activate the subscription.
- [ ] Send invalid-signature, wrong-amount, wrong-currency, unknown-reference and non-success callback fixtures; none may mark a record paid.
- [ ] Confirm the retail checkout routes and records remain unchanged.
- [ ] Confirm supplier payout is still disabled and dual settlement approval remains a manual-processing control only.

After all sandbox checks pass, set `B2B_OPAY_ENABLED=false` again. Only after the owner separately approves a live rollout should production OPay endpoints/credentials be configured and `B2B_OPAY_ENABLED=true` set. Do not use live charges during development or QA.
