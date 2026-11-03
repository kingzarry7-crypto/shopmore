# Shop More Marketplace Checkout Redesign Implementation Plan

> **For agentic workers:** Use the host's available task-by-task implementation workflow. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Turn the existing Shop More checkout into a clear, mobile-first, real-data checkout that displays actual cart, address, delivery fee, configured payment choices, and safe order confirmation.

**Architecture:** Keep the current hash-routed storefront in `index.html` and the current authenticated `/api/orders`, `/api/addresses`, and public `/api/store-settings` contracts. The browser may render a shipping estimate from fetched store settings, but the backend remains authoritative for product prices, stock, shipping, coupon discount, order totals, and payment status. Keep visual changes in `assets/premium.css`; do not introduce a new checkout framework or change database schema.

**Tech Stack:** Vanilla JavaScript and HTML, CSS, Node.js built-in test runner (`node:test`), Supabase-backed API routes, Cloudflare storefront build.

## Global Constraints

- Work only on `feature/shopmore-marketplace-checkout-redesign`; preserve the backup branch `backup/shopmore-before-marketplace-redesign-2026-11-03`.
- Preserve all product IDs, titles, prices, sale prices, categories, options, images, inventory, customer records, and existing order history.
- Use only real product and store settings data. Do not invent reviews, stock, sold counts, courier services, delivery dates, pickup, discounts, or trust guarantees.
- Show only OPay/PalmPay manual transfer options when the corresponding account name and account number are configured. Cash on delivery remains available because the current order API accepts it. Do not add card payment.
- Manual transfer remains pending until admin verification. Do not bypass the 20-minute server-issued expiry or the transfer-reference verification path.
- Backend remains authoritative for price, stock, shipping, coupon, order creation, and payment state.
- No database migration, production setting mutation, merge to `main`, production deployment, or Vercel action.

---

### Task 1: Make checkout data and payment availability truthful

**Files:**
- Modify: `index.html` checkout data loading, summary, payment choices, and order submission.
- Modify: `api/_store-settings.js` to expose a reusable payment-account availability check.
- Modify: `api/orders.js` to enforce configured payment methods before order creation.
- Create: `test/checkout-flow.test.js` and `test/orders-payment-methods.test.js`.

**Interfaces:**
- Consume `GET /api/store-settings` response `{ settings }`, including `shipping_fee`, `free_shipping_from`, `opay_account_name`, `opay_account_number`, `palmpay_account_name`, and `palmpay_account_number`.
- Consume `GET /api/addresses` response `{ addresses }` for the signed-in user.
- Continue submitting `POST /api/orders` with `items`, `customer`, `paymentMethod`, `paymentProvider`, and `couponCode`.
- Continue using `PATCH /api/orders` with `id` and `paymentReference` to submit a transfer reference.

- [ ] **Step 1: Add focused failing tests**

Assert that checkout:
1. Calls and uses the real settings endpoint before presenting payment methods.
2. Offers OPay only when both OPay account name and account number exist.
3. Offers PalmPay only when both PalmPay account name and account number exist.
4. Retains COD and never adds card payment.
5. Requires email because `api/orders.js` currently requires all seven customer fields, including email.
6. renders subtotal using the existing `sub()` function (the current checkout calls the nonexistent `subtotal()`).
7. Shows a clear unavailable state if store settings cannot be loaded, rather than quoting a fallback delivery fee or offering unconfigured transfer details.
8. Continues to state that a submitted transfer reference awaits admin verification.

- [ ] **Step 2: Verify the relevant failure**

Run: `node --test test/checkout-flow.test.js`

Expected: assertions fail against the current checkout because it statically lists both transfer methods, treats email as optional, calls `subtotal()`, and does not gate checkout on a successful settings fetch.

- [ ] **Step 3: Implement the minimum behavior**

Load `/api/store-settings` with `cache: 'no-store'` before rendering checkout. Add `isPaymentMethodConfigured(settings, provider)` in `api/_store-settings.js`; require both the configured account name and account number. In `api/orders.js`, reject unknown payment methods/providers and reject manual transfer if the matching account is not configured, before creating the order. Keep COD exempt from transfer-account checks. Use the returned fee and free-shipping threshold to show the same estimate that the backend calculates. Do not render a shipping total when settings are unavailable; render a retryable checkout notice instead. Gate OPay and PalmPay separately on complete account details; keep COD. Require the email field to match the backend contract. Correct the subtotal call to `sub()`. Do not add a client-side paid state or trust browser-calculated totals.

- [ ] **Step 4: Verify the focused pass**

Run: `node --test test/checkout-flow.test.js`

Expected: all focused assertions pass.

- [ ] **Step 5: Run the affected integration check**

Run: `node --test test/admin-coupons-checkout.test.js test/admin-manual-payment-verification.test.js`

Expected: existing coupon and manual-payment verification contracts remain intact.

- [ ] **Step 6: Commit the passing deliverable**

Commit message: `fix: show only configured Shop More checkout payments`.

### Task 2: Build a complete marketplace checkout presentation

**Files:**
- Modify: `index.html` checkout markup and checkout event binding.
- Modify: `assets/premium.css` approved palette, checkout panels, order lines, and mobile layout.
- Modify: `index.html` to load the existing `assets/product-detail.css` and remove unsupported product-page delivery/payment claims.
- Modify: `test/checkout-flow.test.js` and `test/checkout-discount-safety.test.js`.

**Interfaces:**
- Continue using `cart`, `P(id)`, `money(value)`, `sub()`, `ship()`, `esc(value)`, and `profile` already defined in `index.html`.
- Preserve saved-address selection through `GET /api/addresses`; selecting a saved address populates recipient name, phone, street address, city, and state.

- [ ] **Step 1: Add focused failing tests**

Assert the checkout markup includes:
1. Distinct contact, delivery address, payment, and order-review sections.
2. Actual cart product image (when present), product name, selected size/color, quantity, and line total.
3. Subtotal, configured delivery fee/free-shipping result, coupon field, and total.
4. A saved-address option when saved addresses exist.
5. Responsive checkout classes and no fixed desktop-only two-column inline layout.
6. No rider note field unless the order API persists it; no invented delivery-method selector or courier promise.

- [ ] **Step 2: Verify the relevant failure**

Run: `node --test test/checkout-flow.test.js`

Expected: new markup assertions fail against the existing compact checkout.

- [ ] **Step 3: Implement the minimum behavior**

Replace the current inline checkout layout with semantic sections and named CSS classes. Use real cart entries and current selected options; keep the existing saved-address API and form binding. Use separate first and last name fields because the order endpoint requires both. Keep address collection to street, city, and state. Show a single standard delivery method because no configurable courier/pickup catalogue exists. Use the approved white, `#0F6E56`, `#E1F5EE`, `#FAECE7`, and `#FAEEDA` palette. On small screens stack sections and keep the order summary readable without horizontal scrolling; on wider screens use a two-column form and summary.

- [ ] **Step 4: Verify the focused pass**

Run: `node --test test/checkout-flow.test.js`

Expected: all checkout structure assertions pass.

- [ ] **Step 5: Run the affected integration check**

Run: `npm test`

Expected: the complete existing and new Node test suite passes.

- [ ] **Step 6: Commit the passing deliverable**

Commit message: `feat: redesign Shop More marketplace checkout`.

### Task 3: Verify order and payment completion paths

**Files:**
- Modify: `index.html` order submission, payment instruction modal, and confirmation rendering only if needed.
- Modify: `test/checkout-flow.test.js`.

**Interfaces:**
- Order creation remains `POST /api/orders`; server returns the canonical order object including final `total`, `payment_provider`, and `payment_expires_at`.
- Manual transfer instructions remain fetched from `GET /api/store-settings`; transfer reference is submitted through `PATCH /api/orders`.
- COD continues to the existing order-success route after a successful server response.

- [ ] **Step 1: Add focused failing tests**

Assert the client uses the server-returned order total and expiry for transfer instructions; fails closed if the selected account is no longer configured; shows the order reference and exact amount; does not mark manual transfer paid after reference submission; and keeps the existing COD success path.

- [ ] **Step 2: Verify the relevant failure**

Run: `node --test test/checkout-flow.test.js`

Expected: assertions expose any client-side fallback amount, locally invented expiry, or false paid status.

- [ ] **Step 3: Implement the minimum behavior**

Retain the server-returned order object as the only source for final total and expiry. If account details are unavailable at payment-instruction time, clearly tell the customer not to transfer and direct them to Shop More support; never display stale account details. Display order reference and exact amount, allow transfer reference submission, and explicitly leave the order pending verification. Preserve existing COD success and OPay status polling behavior.

- [ ] **Step 4: Verify the focused pass**

Run: `node --test test/checkout-flow.test.js`

Expected: all completion-path assertions pass.

- [ ] **Step 5: Run full verification**

Run: `npm run check && npm test && npm run build:cloudflare`

Expected: syntax checks, all Node tests, and Cloudflare storefront build complete with exit code 0.

- [ ] **Step 6: Commit the passing deliverable**

Commit message: `test: verify Shop More checkout payment paths`.

## Unresolved externally observable decisions

- No new payment provider, delivery method, courier, pickup service, delivery-time promise, or refund guarantee is introduced. Those remain unavailable until the store owner configures a real provider/service and the backend supports it.
- The current order API requires an email address even though the existing checkout labels it optional. This implementation will make it required in the form so customers are not surprised by a backend rejection.
- The current backend supports a single delivery fee/threshold and validates city/state; it does not expose courier selection or a delivery ETA. The customer-facing checkout will accurately show standard delivery and the configured fee only.
