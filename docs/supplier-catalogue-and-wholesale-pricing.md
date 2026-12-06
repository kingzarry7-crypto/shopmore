# Supplier catalogue and wholesale pricing

## Supplier workspace
Signed-in users who already have a ShopMore supplier application can open `/supplier-listings.html`. They can create private product drafts, describe the product, provide HTTPS image URLs, set an available quantity and define up to ten wholesale price tiers.

Drafts are private. A supplier may edit a draft, a rejected listing or a listing that needs more information. A listing pending review, under review, approved or suspended cannot be overwritten by the supplier.

## Wholesale pricing rules
- Prices are stored in NGN per unit.
- The first price tier must start at the minimum order quantity (MOQ).
- Tier quantities must increase.
- A larger quantity tier cannot have a higher per-unit price than the previous tier.
- MOQ and available quantities must be whole numbers in the range 1–1,000,000 and 0–1,000,000 respectively.
- Submitting for review requires available quantity to cover MOQ.

These fields are supplier-provided listing metadata only. This phase does not calculate customer carts, reserve stock, accept wholesale orders or settle supplier proceeds.

## Submission and moderation
Suppliers can save private drafts after submitting a supplier application. Submission for manual review requires:
- Supplier verification status `verified`.
- Supplier account status `active`.
- Subscription status `active` with a future period end.

ShopMore administrators can start review, approve, reject, request more information or suspend approved listings. Server-side admin allowlisting and a database admin-role check protect the review actions. Every workflow transition is written to a private audit table.

An approved listing remains in the supplier catalogue. It is not copied into `public.products`, does not appear in the retail storefront and cannot be checked out by customers in this phase.

## Payment and rollout boundary
No payment gateway is called, no payment link or subscription charge is created, and no supplier payout is initiated. Subscription activation remains separate. This phase does not enable B2B buyer checkout, orders, commission calculation or settlement.

## Files
- `supplier-listings.html`: responsive supplier product draft and wholesale tier editor.
- `api/supplier/listings.js`: authenticated supplier listing API.
- `api/admin/supplier-listings.js`: admin-only moderation API.
- `supabase/migrations/20261206141321_supplier_catalogue_wholesale_pricing.sql`: private listing, pricing-tier, audit and moderation RPC schema.
- `admin.html`: supplier product moderation panel in the existing Supplier verification tab.
