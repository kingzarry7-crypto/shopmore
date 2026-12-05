# Product Fast Navigation and Silent Loading Design

Date: 2026-12-05
Repository: kingzarry7-crypto/shopmore

## Goal
Make product-card taps open product details quickly without a full document refresh, while using the existing ShopMore zigzag loader only during actual asynchronous loading.

## Approaches considered
1. Keep normal links and optimize only the full-page loading experience. Lowest implementation risk, but still reloads the whole storefront.
2. Intercept same-origin product links and route through the existing client-side renderer (recommended). Reuses current route parsing, product detail rendering, and zigzag animation; avoids a full reload.
3. Prefetch every product detail aggressively. Potentially faster repeat navigation, but adds network and cache complexity and can waste bandwidth on mobile.

## Selected design
Use approach 2, with lightweight opportunistic reuse of already-loaded product data. Intercept only unmodified left-clicks on same-origin product links; preserve open-in-new-tab, modifier keys, external links, and normal browser navigation. Update browser history with pushState, render the product route in-app, and keep popstate/back navigation working.

## Loading experience
- Reuse the existing branded zigzag navigation loader.
- If product data is already available locally, render immediately and avoid showing a needless loading flash.
- If data must be fetched, show the zigzag promptly and hide it as soon as usable product details are ready.
- Keep the existing site shell/header stable where the current renderer supports it.
- On failure or missing product, show a quiet retry/back path rather than leaving the loader active.

## Scope and compatibility
- Limit changes to product-card navigation, product route loading, and associated tests.
- Do not change pricing, promotions, inventory, checkout, authentication, product data contracts, or unrelated navigation.
- Preserve direct product URLs, refresh behavior, browser Back/Forward, and opening links in a new tab.
- Do not modify Vercel configuration or deployment settings.

## Verification
- Add or update tests for in-app product navigation, history/back-forward behavior, modifier-click/native-link behavior, loading visibility, and failure cleanup.
- Run the relevant storefront tests and available build checks.
- Report Cloudflare/CircleCI deployment status separately; passing code checks do not imply production deployment.
