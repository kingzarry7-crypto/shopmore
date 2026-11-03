# ShopMore Cart, Account, Responsive UI, and Verification Design

## Goal

Repair the ShopMore customer journey so cart operations, account controls, saved addresses, sign-up verification, and layouts work reliably across mobile, tablet, and desktop without changing the storefront's branding or payment safety rules.

## Approved scope

- Repair cart rendering and totals, including the incorrect subtotal function reference and quantity input updates.
- Keep cart count, item quantities, removals, subtotal, and total synchronized after every cart change.
- Make Account Details editable using the existing authenticated profile API and current profile fields.
- Make account navigation actions functional; route My Orders to order history and Wishlist to the wishlist rather than the orders route.
- Implement reusable saved delivery addresses on the customer's account. Each address is owned by the authenticated customer; customers can add, edit, delete, and select an address. Never expose another customer's addresses.
- After a valid sign-up verification code is accepted, establish the authenticated session automatically and continue into the signed-in experience. Do not require a second login. Keep invalid/expired-code errors explicit and avoid a noisy success modal.
- Fix responsive layouts at 320–480px mobile, 481–768px tablet, and 769px+ desktop. Avoid horizontal overflow and retain existing ShopMore colors, typography, branding, and payment behavior.
- Preserve manual bank-transfer safeguards: order/payment status must not be marked paid based only on a customer-submitted transfer reference.
- Keep changes on `feature/admin-payment-safety` as a reviewable PR. Do not merge, deploy, alter production data, or access/change Vercel.

## Design and data flow

The existing single-page storefront remains the UI entry point. Cart behavior stays in its current client-side cart state and render/bind lifecycle. Account profile changes continue through the authenticated `/api/profile` endpoint. Saved addresses require an authenticated API and an ownership-enforced database table/policy; implementation must inspect the existing Supabase schema and API conventions before choosing the migration shape. Address writes must be scoped to the authenticated user on the server, not trusted from a client-supplied user ID.

Verification must use the existing signup/code-verification provider flow. On successful verification, the server/client must persist or return the valid auth session through the existing Supabase auth integration, then navigate to the account. Do not weaken code expiry, one-time-use, or email ownership checks.

Responsive changes should use the existing stylesheet and component markup, replacing brittle fixed widths/inline grid declarations with fluid minmax/flex rules and breakpoints. Keep the product-detail two-column layout only where space permits and stack it on narrow screens.

## Error and success behavior

- Empty cart: show the existing empty-cart state; no subtotal exception.
- Invalid quantity input: normalize to a minimum quantity of one; update state and totals.
- Failed profile/address save: preserve entered values and show a concise actionable error.
- Address list empty: show a useful empty state and an Add address action.
- Verification rejected or expired: remain signed out and show a concise error.
- Verification accepted: automatically establish the session, redirect to the signed-in account, and use a quiet inline/toast success response.
- Narrow viewport: no page-level horizontal scrolling; controls remain reachable and legible.

## Testing and acceptance

- Add focused Node tests for cart subtotal/rendering and quantity update behavior, account route/action wiring, verification session handoff, and address ownership/API behavior using the repository's existing test conventions.
- Use TDD: demonstrate each new behavioral test failing for the missing behavior before implementation, then pass it without weakening assertions.
- Run focused tests, then `npm test` and `npm run check`.
- Inspect rendered pages at 320, 375, 480, 481, 768, 769, 1024, and 1440px; verify no horizontal overflow on home, product detail, cart, checkout, account, orders, and auth/verification views.
- Review Supabase RLS/policies for address ownership. Do not apply production migrations or mutate production customer data as part of this task.

## Non-goals

- No redesign, brand refresh, payment-provider change, or checkout payment-state change.
- No production release or merge until the user separately approves it.
- No Vercel access, configuration, deployment, or integration changes.
