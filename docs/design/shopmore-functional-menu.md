# ShopMore Functional Slide-Out Navigation Menu

## Goal
Replace the homepage header's current top-left browse link (which only navigates to `#/shop`) with an accessible, functional slide-out navigation menu. Preserve the existing ShopMore visual theme, header, hero, product sections, checkout, and existing routes.

## User experience
- Tapping the top-left menu control opens a left-side drawer and a dimmed backdrop.
- The drawer exposes real navigation destinations: Home, Shop All, existing product categories, My Account, My Orders, Wishlist, Shopping Bag, About ShopMore, Contact, and Help/Why ShopMore.
- Links use the app's existing hash routes and current category query format. Account and orders retain their existing authentication behavior; wishlist and cart use existing state and routes.
- Tapping the close control, backdrop, or Escape closes the drawer. Selecting a destination closes the drawer before navigation.
- The menu control reports expanded/collapsed state with `aria-expanded` and references the drawer with `aria-controls`. Drawer has an accessible label; keyboard focus remains usable and visible.
- On narrow screens the drawer fits the viewport and scrolls internally; on wider screens it remains a compact left panel. Reduced-motion preference disables slide animation.

## Implementation boundaries
- `index.html`: update `shell(view)` to render the menu button, drawer, backdrop, and menu links; add focused drawer styles; extend `bind()` with open/close, Escape, backdrop, and navigation handling.
- `test/storefront-assets.test.js`: add regression checks for the drawer structure, route targets, accessibility attributes, and event hooks. Extend existing browser/integration tests if available to verify open/close and navigation behavior.
- No new API endpoints, database tables, product fixtures, fake content, or external dependencies.
- Do not alter the restored homepage hero, checkout/payment logic, account APIs, production data, or Vercel configuration.

## Failure and edge behavior
- If JavaScript fails, the menu trigger should still have a valid fallback destination to `#/shop` rather than becoming a dead control.
- Opening the menu must not trigger route navigation. Closing it must not alter cart, wishlist, or account state.
- Route changes and rerenders must leave the drawer closed; event handlers must be rebound by the existing `bind()` lifecycle.
- Body scroll should be prevented only while the drawer is open and restored on every close path.

## Verification
- Run existing syntax checks and the full storefront test suite.
- Add tests for all menu hrefs and required accessibility attributes.
- Verify drawer open/close via trigger, close button, backdrop, and Escape; verify selecting each destination closes the drawer and reaches its intended existing route.
- Verify mobile viewport overflow, reduced-motion behavior, and no changes to hero markup or checkout flows.
- Keep changes on a dedicated feature branch and submit a reviewable PR. Do not merge or deploy until the user approves release.

## Decisions
The menu should expose only destinations already implemented in the current storefront. Any destination that does not have a real route should be omitted rather than represented by a sample page.
