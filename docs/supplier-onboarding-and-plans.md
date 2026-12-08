# Supplier onboarding and subscription plans

## Supplier application
Existing signed-in ShopMore accounts can submit a supplier application at `/supplier-application.html`. Applications capture business/trading name, business phone, registration type, CAC number when applicable, business address, product category, short business description, selected plan and explicit terms acceptance.

The API requires a valid ShopMore user session and submits through a service-role-only database RPC. Application resubmission is allowed only for applications in `rejected` or `needs_information` state. An existing pending/under-review/verified account cannot overwrite its application.

Do not collect BVN, NIN, passwords, full bank account numbers or raw identity documents in this form. Verification documents and bank ownership checks belong in the later approved verification-provider integration.

## Plans
- Starter: ₦10,000/month; proposed 5% commission.
- Professional: ₦25,000/month; proposed 3.5% commission.
- Enterprise: custom pricing and commission, subject to a negotiated agreement.

The rates are proposed plan metadata and will need to be reflected in the commission ledger before supplier sales are enabled.

## Seven-day free trial
- The first time ShopMore manually approves a supplier, a seven-day free trial starts automatically.
- The trial unlocks the supplier workspace for testing without collecting payment.
- The trial is one-time per supplier account and is not granted again to previously paid or previously trialled suppliers.
- ShopMore's existing five-minute scheduled cleanup expires trials. Expired accounts are moved to past_due/pending, supplier catalogue and order APIs return a subscription-required response, and the seller dashboard asks the supplier to update their subscription.
- Products that were active before trial expiry are recorded and unpublished. After a verified subscription payment, only those previously active products are restored; products already inactive before expiry remain inactive.
- Expiry also sends a push notification linking to the seller dashboard.

## Payment boundary
This phase only records a supplier's selected plan. It does not create payment links, contact payment providers, charge a card/bank account, mark subscriptions as active, or initiate a payout. Supplier subscription remains inactive until a separate payment integration is implemented and a verified provider webhook is validated.

No live or sandbox payment request is generated in this phase. No actual money moves.

## Access and rollout
- Application submission requires an existing authenticated ShopMore account.
- Manual ShopMore admin review remains mandatory.
- Seller listings and customer checkout remain disabled.
- Existing B2C products and checkout are not changed.
- Launch remains controlled, with a small, manually approved supplier cohort.

## Files
- `supplier-application.html`: responsive business onboarding page.
- `api/supplier/plans.js`: public read-only plan catalogue.
- `api/supplier/application.js`: authenticated application create/read.
- `api/supplier/plan.js`: authenticated plan selection.
- `supabase/migrations/20261206141320_supplier_onboarding_and_plans.sql`: plan catalogue and atomic application/plan-selection RPCs.
