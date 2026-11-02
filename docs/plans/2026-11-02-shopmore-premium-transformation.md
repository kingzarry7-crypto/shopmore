# Shop More Premium Storefront and Private Admin Implementation Plan

> **For agentic workers:** Use the host's available task-by-task implementation workflow. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Transform Shop More into a premium, mobile-first Nigerian storefront with a genuinely separate administrator experience and a Cloudflare-hosted public frontend, without changing the existing Supabase, OPay, or Railway backend contracts.

**Architecture:** Keep the existing Node.js API server on Railway as the trusted backend for Supabase service-role operations, OPay callbacks, scheduled cleanup, and the administrator HTML. Build a public-only static artifact for Cloudflare and route API requests plus one configured private administrator path through a Cloudflare Worker to Railway. The administrator path is supplied by deployment configuration, never linked or rendered in the customer UI, and every privileged API continues to require server-verified admin authorization.

**Tech Stack:** Existing Node.js HTTP server, plain HTML/CSS/JavaScript, Supabase Auth/Postgres/Storage, OPay, Cloudflare Workers Static Assets, Wrangler, Node.js built-in test runner, GitHub Actions.

## Global Constraints

- Work only on `feature/premium-storefront-private-admin`; do not change `main`.
- Do not expose or commit Supabase service-role credentials, OPay private credentials, Resend credentials, or the private admin path.
- No admin links, labels, dashboard entry points, or admin HTML in the public Cloudflare static artifact.
- A customer session must never authorize admin APIs; role checks remain server-side on every privileged endpoint.
- Preserve customer login/signup, profile, order history, checkout, OPay create/status/callback, pay-on-delivery, inventory, and email behavior unless a focused test proves a necessary correction.
- Cloudflare is the public frontend; Railway remains the API/admin origin. Do not remove or repoint the existing Railway service during this branch.
- Do not deploy, change production DNS, or alter live environment variables until the branch has passed checks and the user explicitly approves the deployment settings.

---

### Task 1: Separate the private admin surface from the public storefront

**Files:**
- Modify: `server.js`
- Modify: `index.html`
- Modify: `README.md`
- Modify: `.env.example` (if present; inspect before editing)
- Test: `test/admin-routing.test.js`
- Modify: `package.json`

**Interfaces:**
- Server configuration: `ADMIN_PATH` is an environment-only path; when unset, no administrator page is served.
- The public app continues to call `/api/*` on its same origin.
- Existing admin APIs continue to use `requireAdmin(req, res)`.

- [ ] **Step 1: Add focused failing tests**

Use `node:test` against an exported, side-effect-free route resolver. Assert that `/admin.html` and `/admin` are not public routes, that an unset `ADMIN_PATH` disables the private page, that the configured exact path maps to the admin page, and that near-match paths do not.

- [ ] **Step 2: Verify the relevant failure**

Run: `node --test test/admin-routing.test.js`

Expected: tests fail because the current server publicly maps `/admin` to `admin.html` and serves `admin.html` as a normal static file.

- [ ] **Step 3: Implement the minimum behavior**

Extract path resolution from `server.js` into `lib/routes.js`. Serve `admin.html` only when `ADMIN_PATH` is configured and the request path exactly matches it. Return 404 for `/admin`, `/admin/`, and `/admin.html`; do not allow direct static access to `admin.html`. Add noindex/no-follow and no-store headers to the private page. Remove the conditional Admin dashboard link from the customer account UI. Do not add an admin link elsewhere.

- [ ] **Step 4: Verify the focused pass**

Run: `node --test test/admin-routing.test.js`

Expected: all exact-path, disabled-path, and public-path assertions pass.

- [ ] **Step 5: Run the affected integration check**

Run: `npm run check`

Expected: server and route modules parse without syntax errors.

- [ ] **Step 6: Commit the passing deliverable**

```bash
git add server.js index.html lib/routes.js test/admin-routing.test.js package.json README.md
git commit -m "feat: isolate administrator access from storefront"
```

### Task 2: Create a premium, responsive customer storefront

**Files:**
- Create: `assets/premium.css`
- Modify: `index.html`
- Create: `test/storefront-assets.test.js`

**Interfaces:**
- Existing hash routes and DOM event selectors remain unchanged.
- `index.html` loads `/assets/premium.css` after its current base stylesheet.
- Product, cart, checkout, account, and order content remains rendered by the existing app.

- [ ] **Step 1: Add focused failing tests**

Assert that the storefront references the premium stylesheet, keeps the existing route parser and checkout form identifiers, and that the stylesheet defines keyboard focus, reduced-motion, narrow-screen navigation, product-grid, and form layouts.

- [ ] **Step 2: Verify the relevant failure**

Run: `node --test test/storefront-assets.test.js`

Expected: tests fail because the premium stylesheet is not yet linked or present.

- [ ] **Step 3: Implement the minimum behavior**

Add a cohesive premium design system using the existing forest-green and warm-neutral brand direction: refined typography, generous spacing, high-contrast calls to action, consistent cards, improved product imagery, responsive navigation, touch-friendly controls, visible focus, and reduced-motion support. Keep all existing JavaScript hooks and form names intact.

- [ ] **Step 4: Verify the focused pass**

Run: `node --test test/storefront-assets.test.js`

Expected: the stylesheet and compatibility assertions pass.

- [ ] **Step 5: Run the affected integration check**

Run: `npm run check`

Expected: storefront and server scripts parse and the existing checkout selectors remain present.

- [ ] **Step 6: Commit the passing deliverable**

```bash
git add assets/premium.css index.html test/storefront-assets.test.js
git commit -m "feat: refresh Shop More storefront design"
```

### Task 3: Build and route the Cloudflare public frontend

**Files:**
- Create: `cloudflare/worker.js`
- Create: `wrangler.jsonc`
- Create: `scripts/build-cloudflare.js`
- Modify: `package.json`
- Modify: `.gitignore`
- Modify: `README.md`
- Test: `test/cloudflare-build.test.js`

**Interfaces:**
- Build output: `dist/`, containing only public storefront HTML and public assets; never `admin.html`.
- Worker bindings: `ASSETS` (static assets), `API_ORIGIN` (Railway HTTPS origin), and `ADMIN_PATH` (same private path configured on Railway).
- Worker routes `/api/*` and the exact configured private admin path to Railway; other requests are served from public static assets.

- [ ] **Step 1: Add focused failing tests**

Assert that the build copies the storefront and required public assets, excludes `admin.html`, excludes private environment files, and that the Worker forwards API and exact private admin requests while serving normal storefront requests from `ASSETS`.

- [ ] **Step 2: Verify the relevant failure**

Run: `node --test test/cloudflare-build.test.js`

Expected: tests fail because the Cloudflare build script, Worker, and config do not exist.

- [ ] **Step 3: Implement the minimum behavior**

Create a deterministic build script that copies `index.html` and `assets/` into `dist/` and explicitly excludes administrator files and secrets. Create a Worker using Cloudflare Static Assets that proxies API and the configured private path to `API_ORIGIN`, preserving method, headers, query, body, and response status. Reject an unset or malformed backend origin with a clear 503 rather than silently serving broken API routes. Do not add the Railway origin or private path as public literals.

- [ ] **Step 4: Verify the focused pass**

Run: `node --test test/cloudflare-build.test.js`

Expected: public-only artifact and proxy routing assertions pass.

- [ ] **Step 5: Run the affected integration check**

Run: `npm run build:cloudflare` and `npm run check`

Expected: `dist/` contains the customer app and assets but no admin HTML or environment files; Node checks pass.

- [ ] **Step 6: Commit the passing deliverable**

```bash
git add cloudflare/worker.js wrangler.jsonc scripts/build-cloudflare.js package.json .gitignore README.md test/cloudflare-build.test.js
git commit -m "feat: add Cloudflare storefront deployment"
```

### Task 4: Verify authorization, inventory behavior, and CI

**Files:**
- Inspect and modify only if tests prove a defect: `api/_supabase.js`, `api/me.js`, `api/admin/*.js`, `supabase/schema.sql`
- Create: `.github/workflows/shopmore-ci.yml`
- Create: focused tests under `test/`
- Modify: `README.md`

**Interfaces:**
- Privileged endpoints continue to call `requireAdmin(req, res)`.
- Customers can read only their own profile, messages, and orders.
- Admin role derives only from server-controlled profile data or the server-side `ADMIN_EMAILS` allowlist, never user-editable metadata.
- Stock reservation/release operations are idempotent under concurrent calls.

- [ ] **Step 1: Add focused failing tests**

Cover customer rejection at every admin API boundary, missing/invalid bearer tokens, profile ownership, repeated/concurrent stock reservation and release, and no accidental admin content in the public build.

- [ ] **Step 2: Verify the relevant failure**

Run the focused Node test files and SQL integration tests against a disposable Supabase test project.

Expected: any failing assertion identifies the exact missing authorization or idempotency behavior; tests must not depend on production customer or order data.

- [ ] **Step 3: Implement the minimum behavior**

Correct only demonstrated gaps. For stock functions, lock the order row before reading or changing `stock_reserved`, and keep stock changes and reservation state updates in one transaction. Keep role authorization out of user-editable `user_metadata`. Add a CI workflow that runs Node tests, `npm run check`, and the public Cloudflare build on pull requests.

- [ ] **Step 4: Verify the focused pass**

Run the focused test suite and SQL concurrency checks against the disposable test project.

Expected: customers receive 403 from admin operations; owners can access only their own records; repeated stock operations do not double-reserve or double-release.

- [ ] **Step 5: Run the affected integration check**

Run: `npm test`, `npm run check`, and `npm run build:cloudflare`; inspect the GitHub Actions run.

Expected: all tests and build jobs pass. Payment sandbox and real deployment checks remain separate release gates.

- [ ] **Step 6: Commit the passing deliverable**

```bash
git add api/_supabase.js api/me.js api/admin supabase/schema.sql .github/workflows/shopmore-ci.yml test README.md
git commit -m "test: harden Shop More security and release checks"
```

---

## Unresolved deployment inputs

- The Railway public HTTPS origin to bind to Cloudflare as `API_ORIGIN`.
- The private administrator path to set consistently as `ADMIN_PATH` on Railway and Cloudflare. It must be supplied as a deployment secret/configuration value, not committed to Git.
- The Cloudflare account/zone and target public hostname for the storefront.
- Whether the current OPay merchant is sandbox or production; no live payment mode is changed by this branch.
