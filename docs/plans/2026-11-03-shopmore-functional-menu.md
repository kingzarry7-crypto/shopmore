# ShopMore Functional Slide-Out Menu Implementation Plan

> **For agentic workers:** Use the host's available task-by-task implementation workflow. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Turn ShopMore's top-left browse control into a real, accessible slide-out menu that navigates to existing storefront destinations.

**Architecture:** Keep the feature inside the existing single-page storefront shell. Render the drawer and backdrop from `shell(view)`, attach interaction behavior in the existing `bind()` lifecycle, and use the app's current hash routes and wishlist/cart handlers. Add focused source-regression tests without changing the homepage hero, checkout, account APIs, or backend.

**Tech Stack:** HTML, CSS, vanilla JavaScript, Node.js built-in test runner, GitHub Actions, Cloudflare storefront build.

## Global Constraints

- Modify only `index.html` and `test/storefront-assets.test.js` for application behavior and tests.
- Add the approved design document at `docs/design/shopmore-functional-menu.md` and this plan at `docs/plans/2026-11-03-shopmore-functional-menu.md`.
- Use existing routes only: `#/`, `#/shop`, `#/shop?category=<category>`, `#/account`, `#/orders`, `#/cart`, `#/about`, `#/contact`, and `#/why`.
- Wishlist must call the existing `showWishlist()` behavior; do not invent a wishlist route.
- The menu trigger keeps `#/shop` as its no-JavaScript fallback.
- Preserve existing auth behavior for account and orders.
- Do not change homepage hero markup, checkout/payment behavior, API/database code, product fixtures, production data, deployment configuration, or Vercel.
- Keep work on `feature/functional-slide-out-menu`; open a reviewable PR and do not merge or deploy without explicit release approval.

---

### Task 1: Add regression tests for the functional menu

**Files:**
- Modify: `test/storefront-assets.test.js`

**Interfaces:**
- Consumes: current `shell(view)` markup, `bind()` lifecycle, and existing hash routes in `index.html`.
- Produces: regression coverage for drawer markup, route destinations, accessibility state, and interaction wiring.

- [ ] **Step 1: Add focused assertions**

Add a test that asserts:
- The header menu trigger is a button with `class="lux-menu"`, `aria-controls="shopmore-navigation-drawer"`, and `aria-expanded="false"`; a matching `noscript` link to `#/shop` preserves the browse fallback when JavaScript is unavailable.
- The drawer has `id="shopmore-navigation-drawer"`, `role="dialog"`, `aria-modal="true"`, and an accessible label.
- A separate backdrop has a stable data attribute and a close button has an accessible name.
- Drawer destinations include Home, Shop All, Fashion, Electronics, Home category, Beauty, Grocery, My Account, My Orders, Shopping Bag, About Shop More, Contact, and Why Shop More.
- Wishlist is represented by a button wired to the existing `showWishlist` handler, not a fabricated hash route.
- Source includes open/close handlers, Escape handling, body scroll lock/unlock, and reduced-motion CSS.
- The existing hero regression test remains unchanged and continues to assert its three original slides.

- [ ] **Step 2: Verify the expected failure**

Run: `node --test test/storefront-assets.test.js`

Expected: the new menu test fails because the current header still renders a `#/shop` anchor and has no drawer markup or interaction handlers; existing tests remain passing.

- [ ] **Step 3: Commit the red test**

```bash
git add test/storefront-assets.test.js
git commit -m "test: cover ShopMore slide-out navigation"
```

### Task 2: Implement the accessible slide-out menu

**Files:**
- Modify: `index.html`

**Interfaces:**
- Consumes: `shell(view)`, `bind()`, `showWishlist()`, `profile`, and the existing hash routes.
- Produces: `#shopmore-navigation-drawer`, `[data-shopmore-menu-open]`, `[data-shopmore-menu-close]`, `[data-shopmore-menu-backdrop]`, and `[data-shopmore-menu-wishlist]` controls.

- [ ] **Step 1: Replace the menu anchor in `shell(view)`**

Render a real `button type="button"` as the top-left trigger, retaining `class="lux-menu"`, visible menu glyph, accessible name, `aria-controls`, and initial `aria-expanded="false"`. Keep a `href="#/shop"` fallback only if the control remains an anchor; prefer the button and a non-JavaScript fallback link within the drawer markup.

Render a backdrop and a left-side drawer with:
- Home: `#/`
- Shop All: `#/shop`
- Categories: `#/shop?category=Fashion`, `Electronics`, `Home`, `Beauty`, `Grocery`
- My Account: `#/account`
- My Orders: `#/orders`
- Wishlist: button with `data-shopmore-menu-wishlist`
- Shopping Bag: `#/cart`
- About ShopMore: `#/about`
- Contact: `#/contact`
- Help / Why ShopMore: `#/why`

Keep all link targets consistent with `parse()`. Do not add settings as a separate menu item unless the existing design explicitly calls for it.

- [ ] **Step 2: Add focused drawer styles**

Add styles adjacent to the existing ShopMore luxury theme styles. Drawer is fixed to the left, constrained by `100dvh` with a `100vh` fallback, internally scrollable, visually consistent with the black/charcoal and gold palette, and layered above the header/mobile navigation. Backdrop dims the rest of the page. Add visible focus styles, safe-area padding, and a short transform/opacity transition. Under `prefers-reduced-motion: reduce`, remove the transition.

- [ ] **Step 3: Implement open and close behavior in `bind()`**

Opening:
- Prevent default only for the trigger if it is an anchor; for the button, do not change the hash.
- Unhide/show the drawer and backdrop, set `aria-expanded="true"`, add an explicit open class/state, save the previously focused element, set `document.body.style.overflow = "hidden"`, and focus the close button or first menu link.

Closing:
- Hide the drawer and backdrop, remove the open class, set `aria-expanded="false"`, restore the body's previous inline overflow value, and return focus to the trigger when appropriate.
- Close on close-button activation, backdrop activation, Escape, and selection of a route link.
- The wishlist action closes the drawer before invoking the existing `showWishlist()`.
- A route rerender starts with the drawer closed because `shell(view)` emits its closed default state.
- Do not alter cart, wishlist, account, or order data when opening/closing.

Use a document-level keydown handler attached once (or safely rebound without duplicate listeners) for Escape. Ensure body overflow is restored even when a route change rerenders the shell.

- [ ] **Step 4: Verify focused tests**

Run: `node --test test/storefront-assets.test.js`

Expected: the new menu assertions pass and the original hero regression test remains passing.

- [ ] **Step 5: Run full checks**

Run:
- `npm test`
- `npm run check`
- `npm run build:cloudflare`

Expected: all existing tests pass, existing syntax checks pass, and the Cloudflare storefront build completes without changing deployment state.

- [ ] **Step 6: Commit the implementation**

```bash
git add index.html
git commit -m "feat: add functional ShopMore navigation drawer"
```

### Task 3: Review the branch and open a draft PR

**Files:**
- Review: `index.html`
- Review: `test/storefront-assets.test.js`
- Review: `docs/design/shopmore-functional-menu.md`
- Review: `docs/plans/2026-11-03-shopmore-functional-menu.md`

**Interfaces:**
- Consumes: passing tests and successful build results from Tasks 1–2.
- Produces: a draft pull request targeting `main`, with no merge or deployment.

- [ ] **Step 1: Inspect the branch diff**

Confirm the diff contains only the four scoped files, and verify the hero markup, checkout/payment logic, account APIs, and deployment configuration are unchanged.

- [ ] **Step 2: Verify CI**

Expected: GitHub Actions test and build checks for the feature branch pass. If any fail, inspect logs and fix on the same branch before opening/refreshing the PR.

- [ ] **Step 3: Open a draft PR**

Create a draft PR from `feature/functional-slide-out-menu` to `main`. State explicitly that it is not merged and no production deployment or Vercel change is authorized.

## Unresolved product decisions

None. The user approved the design and delegated implementation choices within its stated scope.
