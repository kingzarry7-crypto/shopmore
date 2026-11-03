# ShopMore — Professional Store Administration Design

**Project:** `kingzarry7-crypto/shopmore`  
**Target:** `main`  
**Implementation approach:** Separate feature branch and reviewable pull request  
**Deployment:** No deployment without separate approval

## 1. Objectives

Upgrade ShopMore from its current basic admin dashboard into a professional ecommerce management system, while preserving existing customers, products, orders, payment records, and storefront functionality.

The system must keep the owner in control of sensitive operations and must never treat a customer-submitted bank-transfer reference as proof of payment.

## 2. Delivery phases

### Phase 1 — Core store operations

**Dashboard**
- Daily, weekly, and monthly sales summaries.
- Paid, unpaid, and pending-payment totals.
- Order and product performance.
- Best-selling products.
- Low-stock and out-of-stock alerts.
- Pending orders and payment-verification alerts.

**Order management**
- Search by order number, customer name, email, or phone.
- Filter by payment status, fulfilment status, and date.
- Detailed order and customer information.
- Private admin notes and order-status history.
- CSV order export.

**Payment management**
- Separate payment status from fulfilment status.
- Dedicated manual OPay and PalmPay verification workflow.
- Keep manual transfers pending until an authorized admin verifies the funds in the relevant account.
- Record who verified the payment and when.
- Track failed, expired, and refunded payments.
- Preserve provider callback verification for supported automated payments.
- Never mark a payment paid merely because an order is processing, shipped, or delivered.

**Inventory**
- SKU and variant stock tracking where supported by the existing product model.
- Low-stock thresholds and alerts.
- Audited stock adjustments.
- Safe stock reservation and release.
- Prevent duplicate deductions and overselling.

**Delivery**
- Separate packing, dispatch, shipping, and delivery stages.
- Courier and tracking information.
- Delivery fees and notes.
- Failed-delivery and return tracking.

### Phase 2 — Customer and sales growth

- Customer profiles and purchase history.
- Customer search and segmentation.
- Discount codes and promotions.
- Product and best-seller performance reports.
- Improved email and in-app marketing tools.
- Abandoned-cart recovery where existing checkout data supports it.

### Phase 3 — Store administration and security

- Store information, policies, and checkout instructions.
- Shipping and payment settings.
- Staff accounts and role-based permissions, controlled by the owner.
- Admin activity and security logs.
- Financial and inventory exports.
- Operational alerts and backup visibility.

## 3. Architecture

- Keep the existing Cloudflare storefront.
- Keep the existing Railway API and Supabase database.
- Extend existing admin API routes where appropriate; introduce focused routes for separate responsibilities.
- Enforce authorization on the server for every sensitive operation.
- Keep the owner account restricted to `kingzarry7@gmail.com`.
- Keep the existing private admin route private.
- Do not introduce Vercel dependencies or modify Vercel.

## 4. Payment and order safety rules

Payment and fulfilment are independent state machines.

- An order can be awaiting payment while fulfilment remains unstarted.
- Manual OPay/PalmPay transfers remain unconfirmed until an authorized admin checks the receiving account.
- A payment reference supplied by the customer is evidence to investigate, not proof of funds received.
- Changing fulfilment status must never change payment status.
- Every manual verification, refund, and relevant status change must be auditable.
- Repeated requests must not cause duplicate stock deductions or duplicate payment confirmation.

## 5. Data protection

- Inspect the live schema and existing API contracts before designing migrations.
- Use additive, backward-compatible database changes wherever possible.
- Do not delete, reset, or overwrite existing customers, products, orders, or payment records.
- Do not apply production migrations without separate approval.
- Do not expose secrets or private admin routes in public source or responses.

## 6. Testing and acceptance criteria

Before any implementation is considered ready for review:

- Existing storefront and checkout behavior remains intact.
- Existing admin authentication and owner authorization continue to work.
- Manual OPay and PalmPay payments cannot become paid without authorized verification.
- Fulfilment changes cannot confirm payment.
- Stock reservation, release, and deduction are safe against duplicate requests.
- Search, filters, exports, and dashboard totals are tested against representative data.
- New permissions are tested for both authorized and unauthorized users.
- Existing data is preserved.
- Relevant automated tests, type checks, and Cloudflare build checks pass.

## 7. Release controls

- Work on a separate feature branch.
- Submit changes as a reviewable pull request.
- Do not merge the pull request without explicit approval.
- Do not deploy to production without explicit approval.
- Do not touch Vercel.
- Do not apply production database migrations without explicit approval.

## 8. Scope boundary

The three phases describe the complete intended upgrade. Implementation will be broken into reviewable tasks, beginning with Phase 1. Any feature that depends on a schema capability or provider integration not currently present must be verified before implementation rather than assumed.
