# ShopMore Product Fast Navigation Implementation Plan

> **For agentic workers:** Use the host's available task-by-task implementation workflow. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make product-card taps open product details through ShopMore's existing client-side router quickly, without a full document reload, while showing the branded zigzag only when product data is not yet ready.

**Architecture:** Reuse `parse()`, `render()`, `detail()`, `navigateHash()`, the existing delegated document click handler, and the current zigzag loading UI. Intercept only eligible same-origin product links and convert them to the existing hash-route format; render immediately from the in-memory product collection when it is already loaded, otherwise retain the current asynchronous loading path. Keep browser history and native link semantics intact.

**Tech Stack:** Browser JavaScript in `index.html`, Node.js built-in test runner (`node:test`), existing storefront build scripts.

## Global Constraints

- Limit changes to product-card navigation, product route loading, and associated tests.
- Do not change pricing, promotions, inventory, checkout, authentication, product data contracts, or unrelated navigation.
- Preserve direct product URLs, refresh behavior, browser Back/Forward, and opening links in a new tab.
- Do not modify Vercel configuration or deployment settings.
- Reuse the existing branded zigzag loader; do not introduce another animation or dependency.
- Report Cloudflare/CircleCI deployment status separately; passing code checks do not imply production deployment.

---

### Task 1: Add safe in-app navigation for product links

**Files:**
- Modify: `index.html` — delegated `document.addEventListener("click", ...)` handler near the existing hash-link interception.
- Test: `test/checkout-flow.test.js` — append focused product-navigation assertions.

**Interfaces:**
- Consumes: existing `parse()`, `navigateHash(hash)`, `render(false)`, and product links with `href="/product/{slug}"`.
- Produces: delegated navigation behavior for eligible product anchors; no new public API.

- [ ] **Step 1: Add focused failing tests**

Add tests that extract the delegated click-handler source and assert:
1. It finds the nearest anchor whose URL resolves to the current origin and whose pathname matches the product route.
2. It calls `preventDefault()` and routes to `#/product/{encoded-slug}` through the existing navigation helper.
3. It does not intercept clicks with `metaKey`, `ctrlKey`, `shiftKey`, `altKey`, non-left mouse buttons, `target="_blank"`, `download`, external origins, or non-product paths.
4. Existing hash navigation interception remains present.

- [ ] **Step 2: Verify the relevant failure**

Run: `node --test test/checkout-flow.test.js`

Expected: the new product-navigation assertions fail because product anchors currently use normal document navigation.

- [ ] **Step 3: Implement the minimum behavior**

In the existing delegated click handler, before the hash-link branch:
- Resolve the closest anchor from the event target.
- Ignore modified clicks, non-left clicks, downloads, non-self targets, and already-prevented events.
- Parse the anchor URL with the browser URL constructor and require `url.origin === location.origin`.
- Require a pathname beginning with `/product/`; extract the slug segment(s), decode safely, then encode it once for the hash route.
- Prevent default and call the existing hash navigation function with `#/product/` plus the encoded slug.
- Leave all other link behavior untouched. Do not add global click handlers.

- [ ] **Step 4: Verify the focused pass**

Run: `node --test test/checkout-flow.test.js`

Expected: all checkout-flow tests, including the new product-link behavior tests, pass.

- [ ] **Step 5: Run the affected integration check**

Run: `node --test test/storefront-assets.test.js`

Expected: existing hash navigation and storefront asset assertions continue to pass.

- [ ] **Step 6: Commit the passing deliverable**

```bash
git add index.html test/checkout-flow.test.js
git commit -m "fix: route product taps without page reload"
```

### Task 2: Make product rendering immediate when data is already available

**Files:**
- Modify: `index.html` — `render(scroll)`, `routeLoadingView(routeName)`, and existing product detail render path.
- Test: `test/checkout-flow.test.js` — product route loading assertions.

**Interfaces:**
- Consumes: `products`, `productsLoaded`, `productsLoadError`, `detail()`, `navigationRenderId`, and `setNavigationLoading(isLoading)`.
- Produces: immediate product HTML when product data is already loaded; existing zigzag loading and error/retry behavior while product data is unavailable.

- [ ] **Step 1: Add focused failing tests**

Add tests asserting that:
1. A product route with `productsLoaded === true` does not replace the current view with a loading placeholder before rendering `detail()`.
2. A product route while products are still loading retains the existing branded zigzag status and later rerenders after `loadProducts()` resolves.
3. A failed product-data load ends the global navigation loader and leaves the existing retry/browse recovery UI available.
4. A stale asynchronous render cannot overwrite a more recently selected product route (the existing `navigationRenderId` guard remains effective).

- [ ] **Step 2: Verify the relevant failure**

Run: `node --test test/checkout-flow.test.js`

Expected: the immediate-render assertion fails against the current product path, which schedules `detail()` in `requestAnimationFrame` and activates the navigation loader for every product route.

- [ ] **Step 3: Implement the minimum behavior**

Adjust only the product branch in `render(scroll)`:
- Determine whether product data is already available before deciding to show a loading view.
- When loaded, synchronously render `detail()` using the current product collection and do not flash either the route placeholder or global overlay.
- When not loaded, keep the existing zigzag loader and async render flow.
- Preserve the existing `navigationRenderId` stale-render guard, `productsLoadError` recovery view, product review loading, SEO synchronization, and scroll-to-top behavior on route changes.
- Do not start a second product fetch from the click handler; rely on the existing shared `loadProducts()` lifecycle.
- Ensure a product route entered before initial product loading is complete is rendered again when the existing `loadProducts().then(...)` callback fires.

- [ ] **Step 4: Verify the focused pass**

Run: `node --test test/checkout-flow.test.js`

Expected: loaded product routes render without an artificial loading flash; unresolved product routes show the existing zigzag and recover correctly.

- [ ] **Step 5: Run the affected integration check**

Run: `node --test test/storefront-assets.test.js`

Expected: existing route parsing, loading, navigation, and storefront markup tests pass.

- [ ] **Step 6: Commit the passing deliverable**

```bash
git add index.html test/checkout-flow.test.js
git commit -m "perf: render loaded product details immediately"
```

### Task 3: Verify navigation compatibility and storefront build

**Files:**
- Modify only if required: `index.html`
- Test: `test/checkout-flow.test.js` and `test/storefront-assets.test.js`
- Verify: existing full repository test and Cloudflare build scripts.

**Interfaces:**
- Consumes: product route handling and rendering behavior from Tasks 1–2.
- Produces: verified compatibility with direct links, history navigation, and the existing storefront build.

- [ ] **Step 1: Add focused failing tests**

Add or complete assertions for:
1. Direct `/product/{slug}` parsing remains unchanged.
2. Hash product routes remain supported.
3. `popstate` continues to call `render(false)`, allowing Back and Forward to restore the correct product.
4. Recently viewed and saved-product links are covered by the same delegated product-link behavior.
5. A product link with a malformed or empty slug is not transformed into an invalid route.

- [ ] **Step 2: Verify the relevant failure**

Run: `node --test test/checkout-flow.test.js`

Expected: any missing compatibility assertion fails before the final verification change.

- [ ] **Step 3: Implement only required compatibility corrections**

Keep `parse()` and the existing `popstate` listener unchanged unless a failing test demonstrates a product-navigation regression. If a correction is required, limit it to product URL conversion and preserve direct pathname routing.

- [ ] **Step 4: Verify the focused pass**

Run: `node --test test/checkout-flow.test.js test/storefront-assets.test.js`

Expected: all focused product navigation and storefront asset tests pass.

- [ ] **Step 5: Run full integration and build checks**

Run:
- `npm test`
- `npm run check`
- `npm run build:cloudflare`

Expected: the full Node test suite passes, JavaScript syntax checks pass, and the Cloudflare storefront build completes successfully.

- [ ] **Step 6: Commit the passing deliverable**

```bash
git add index.html test/checkout-flow.test.js
git commit -m "test: verify fast product navigation compatibility"
```

## Unresolved product decisions

None. The specification defines the navigation, loading, failure, history, and compatibility behavior. Production deployment remains a separate verification step and is not implied by successful tests or a merged code change.
