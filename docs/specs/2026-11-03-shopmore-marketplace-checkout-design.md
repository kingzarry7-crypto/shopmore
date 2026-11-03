# Shop More Marketplace and Checkout Redesign

## Goal
Upgrade the existing Shop More storefront and checkout into a polished, mobile-first Nigerian marketplace experience while preserving real catalogue data, server-calculated order totals, configured payment methods, and manual payment verification.

## Current architecture
Shop More is a custom storefront, not Shopify. The storefront is served from `index.html` with shared styles in `assets/premium.css` and `assets/product-detail.css`; the Node backend in `server.js` exposes the store APIs and order operations, with Supabase-backed records and a Cloudflare Worker frontend. The existing checkout already creates orders through `POST /api/orders`, supports cash on delivery and configured OPay/PalmPay transfer instructions, and submits transfer references for admin verification. The redesign must improve the presentation and missing customer-facing steps without bypassing these existing server controls.

## Approved visual direction
- Marketplace-style layout, designed mobile-first and responsive on desktop.
- Use the approved palette: white surfaces, accent `#0F6E56`, light green `#E1F5EE`, coral `#FAECE7`, and amber `#FAEEDA`.
- Keep the Shop More brand, current catalogue, product identifiers, prices, sale prices, categories, variants, and stock data intact.
- Product cards and detail pages use real product images and only show ratings, review counts, or stock information when supplied by actual product data.
- Product detail includes a legible title, image gallery, real price/discount, available variants, quantity, and a clear add-to-cart action.

## Checkout behavior
- Tapping Checkout opens a dedicated, readable checkout flow rather than an ambiguous or visually incomplete panel.
- Show the actual cart lines (image, product name, selected options, quantity, unit price, line total), editable quantities/removal, subtotal, configured shipping fee or threshold, coupon result, and final total.
- Collect and display customer contact details and delivery address, reusing saved-address functionality where available. Do not imply an address was saved unless the API confirms it.
- Present only delivery methods or pickup choices that are actually configured and supported by the store. Do not invent courier names, delivery dates, time windows, pickup, delay credits, or guarantees.
- Present only currently supported payment choices: cash on delivery when available and the configured OPay/PalmPay manual transfer flows. Do not add card or wallet methods without a working provider integration and server-side verification.
- For manual transfer, show account name, account number, exact order amount, order reference, and the server-issued expiry. Never display stale or unconfigured bank details. Clearly state that submitting a transfer reference does not mark an order paid; payment remains pending until admin verification.
- Keep coupon validation, shipping calculation, price calculation, stock checks, order creation, and payment state authoritative on the backend. The frontend must display server-returned totals and errors rather than treating client calculations as authoritative.
- Provide a final order review/confirmation state with the order reference and next steps. Clear the cart only at the existing safe point after successful order placement/payment confirmation according to the selected payment method.
- Make validation, API failures, expired payment windows, unavailable payment accounts, out-of-stock changes, and unauthenticated checkout understandable and recoverable.

## Trust and data integrity
- No fake stock, reviews, sold counts, timers, delivery promises, courier services, discounts, or trust badges.
- Preserve existing product and order data; no product/pricing/category edits and no database migration unless separately approved.
- Keep payment verification and existing order authorization checks intact.
- No production deployment, merge to main, live setting changes, or Vercel actions as part of this work.

## Proposed implementation scope
- Modify `index.html` for checkout and storefront rendering/flow.
- Modify `assets/premium.css` and `assets/product-detail.css` for the approved responsive visual system and mobile layouts.
- Modify `server.js` only if inspection proves a required customer-facing API contract is missing; any backend change must preserve server-side totals, stock checks, payment verification, and authorization.
- Add focused Node tests under the existing `test/` directory for checkout rendering/flow and any backend behavior changed.
- Add or update documentation only where it records the verified checkout/payment flow.

## Acceptance criteria
1. Checkout is usable at narrow mobile widths without horizontal overflow and remains clear on desktop.
2. Cart lines, quantities, variants, prices, shipping, coupon result, and total reflect real store/backend data.
3. Address/contact fields are validated and the order request uses the existing authenticated API contract.
4. Only configured delivery and payment options appear.
5. OPay/PalmPay instructions are fetched from the store settings API and use the server-issued order expiry; unavailable accounts fail closed.
6. Transfer-reference submission leaves the order awaiting admin verification.
7. COD and manual-transfer order paths preserve their current correct cart-clearing and order-status behavior.
8. No fake trust claims or fabricated catalogue data are introduced.
9. Existing test suite, focused tests, syntax checks, and Cloudflare build pass.
10. Changes remain on the feature branch; no merge, migration, or deployment occurs.

## Rollback
A pre-change backup branch exists: `backup/shopmore-before-marketplace-redesign-2026-11-03`. The implementation branch is `feature/shopmore-marketplace-checkout-redesign`.
