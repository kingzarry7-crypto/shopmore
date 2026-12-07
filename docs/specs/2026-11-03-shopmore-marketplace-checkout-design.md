# Superseded Checkout Specification — Flutterwave Only

**Status: Superseded on 7 December 2026.**

This document is retained only as a historical pointer. Its former manual-payment design is obsolete and must not be followed.

## Current customer checkout policy

- ShopMore accepts customer checkout through Flutterwave hosted checkout only.
- ShopMore does not accept customer payments by sending money to OPay, PalmPay, personal bank accounts or ShopMore bank accounts.
- Customers are redirected to Flutterwave's hosted payment page. Flutterwave controls which methods appear for the transaction. Where enabled in the Flutterwave merchant settings and available for an NGN transaction, those options may include ATM/debit card and bank transfer.
- ShopMore deliberately omits a per-transaction `payment_options` override so merchant-level Flutterwave settings remain authoritative.
- A customer order is marked paid only after server-side verification confirms a successful Flutterwave transaction with the matching transaction reference, exact NGN amount and NGN currency. The redirect and signed webhook paths both verify with Flutterwave's API.
- Manual payment-reference submission and admin payment approval/rejection are retired. The old endpoints return HTTP 410 and remain admin-protected.
- Historical migration files and historical order fields remain for database upgrade compatibility and audit history. They are not active customer payment workflows.
- Supplier wholesale order requests currently have payment collection disabled. Supplier settlement/payout records are a separate operational workflow and are not customer checkout methods.

## Implementation and rollout

Current implementation: [PR #512](https://github.com/kingzarry7-crypto/shopmore/pull/512).

Apply `supabase/migrations/20261207100000_flutterwave_only_customer_checkout.sql` when deploying. Keep Railway's `FLW_SECRET_KEY` / `FLUTTERWAVE_SECRET_KEY` and Flutterwave webhook secret hash configured with current LIVE credentials. Enable the required card and bank-transfer methods in the Flutterwave dashboard; ShopMore cannot enable merchant payment methods on the merchant's behalf.

Do not use this superseded plan as implementation instructions.
