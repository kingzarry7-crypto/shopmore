# ShopMore branded navigation loading indicator

**Status:** Design for review  
**Date:** 2026-11-03  
**Base:** `main` at `f05f9bf2267a62c0a44d2f8adf99e212377ccaee`

## Goal

When a shopper selects a destination such as Account, Cart, a product detail page, checkout, or order tracking, provide a small, silent ShopMore-branded loading indicator centred on the screen while that destination is genuinely being prepared. The indicator should make navigation feel responsive without introducing artificial waiting.

## Proposed experience

- Show a compact rotating shopping-bag/store-mark indicator in the centre of the viewport, using the existing ShopMore brand colours and styling.
- Use a subtle, non-obscuring backdrop so the current page remains recognisable.
- Keep the indicator silent: no audio, vibration, or sound effects.
- Remove it as soon as the destination is ready; never add a minimum display delay solely for animation.
- Respect `prefers-reduced-motion`: replace rotation with a static branded mark while retaining a clear loading status.
- Expose an accessible status message (for example, `role="status"` with a concise “Loading…” label) and avoid moving focus unexpectedly.
- Keep the indicator visually small and ensure it works on narrow mobile screens as well as desktop.

## Navigation and lifecycle

The current storefront is a single-page application with hash-based navigation and inline CSS/JavaScript. The implementation must first map the existing route/render lifecycle and reuse its navigation mechanism rather than layering a blanket click interceptor over every control.

Show the indicator only for destination transitions that actually have an asynchronous loading phase (such as a data fetch or deferred render). For synchronous hash changes and immediate local renders, do not manufacture a delay just to display the spinner. Hide the indicator when the destination render completes, and on navigation failure or cancellation. Support browser back/forward navigation consistently.

Do not intercept or block unrelated actions such as add-to-cart, quantity changes, form submission, payment actions, or external links unless they are already part of the app's established navigation lifecycle.

## Scope and constraints

- UI-only change; no database schema, customer data, order data, payment state, checkout logic, authentication rules, or API contracts are to change.
- Preserve existing routes, navigation semantics, and storefront branding.
- No production deployment, merge to `main`, or Vercel changes as part of this work.
- Keep implementation on the dedicated feature branch until the user reviews and explicitly approves release.

## Approaches considered

1. **Shared navigation lifecycle indicator (recommended):** connect the overlay to the app's existing route/render lifecycle. This avoids duplicate logic and can distinguish real asynchronous transitions from immediate local navigation.
2. **Per-link click handlers:** simple for a few links, but easy to miss navigation paths and risks interfering with unrelated actions.
3. **Global click interception:** broad coverage but risks false loading states, blocked controls, and brittle behaviour.

Approach 1 is preferred because it provides consistent coverage while preserving the app's existing interaction semantics.

## Verification plan

- Inspect all route entry points and async render/data-loading paths before coding.
- Verify Account, Cart, product details, checkout, and order tracking navigation.
- Verify back/forward navigation, direct URL/hash entry, and navigation errors.
- Confirm no spinner appears for unrelated actions or synchronous transitions that are already ready.
- Test mobile and desktop layouts, keyboard/screen-reader status, and reduced-motion behaviour.
- Run the repository's existing checks and relevant browser/manual tests.
- Review the final diff to confirm no payment, order, customer-data, or backend behaviour changed.

## Open implementation detail

The exact event/hook to attach to will be selected only after inspecting the full navigation and rendering code. The indicator must follow the real completion signal; it must not rely on a guessed timeout.
