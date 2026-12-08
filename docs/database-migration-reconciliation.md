# Supabase migration-history reconciliation

**Audit snapshot:** 2026-12-08  
**Repository:** `main` at `47fe40ad335dac2cb14dd6e0ea89efa8d8602a36`  
**Production project:** `rsywqilmggkbnjektivp`

## Current finding

A name-only comparison found:

- 83 SQL migration files in `supabase/migrations/`.
- 87 migration records in the production Supabase migration history.
- 63 local migration names match a production record name exactly.
- 20 local filenames have no exact-name production record.
- 24 production record names have no exact-name local filename.

These are **name mismatches, not proof that 44 migrations are unapplied or missing**. Several local and production names appear to describe the same feature under different names; every such pair must be checked against SQL content, schema state, and commit history before it can be treated as equivalent.

## Local filenames without an exact production-history name

```text
20261103130000_discount_codes_and_redemptions
20261103150000_store_settings
20261103230000_product_reviews
20261105014500_seller_marketplace_flutterwave
20261106190000_promotion_popup_settings
202611090001_shopmore_ai_customer_support
202612010002_customer_preference_defaults
202612020001_product_brands
20261202133000_delivery_locations_and_city_rates
20261202160000_customer_account_deletion
202612030001_product_import_drafts
202612040001_product_variant_old_price
20261204100000_product_variant_old_price
20261205120000_flash_text_overlay_settings
20261205120000_linkedin_social_profile_setting
20261206100000_promotion_daily_frequency
20261207100000_flutterwave_only_customer_checkout
20261207120000_customer_profile_cover_photos
20261208000200_supplier_auto_publish_admin_controls
20261208120000_supplier_retail_storefront_publishing
```

## Production-history names without an exact local filename

```text
shop_more_initial_schema
harden_shopmore_function_execute
add_store_contact_and_newsletter
ensure_product_images_bucket
fix_public_store_form_access
shopmore_private_owner_admin_allowlist
grant_anon_execute_is_admin_policy_helper
shopmore_store_settings
product_star_reviews
shopmore_seller_marketplace_flutterwave
add_store_promotion_popup_settings
202611090001_shopmore_ai_customer_support
human_ai_created_private_mvp_schema
add_product_brands
add_delivery_locations_and_city_rates
move_admin_helper_to_private_schema
202612030001_product_import_drafts
20261205120000_flash_text_overlay_settings
20261205120000_linkedin_social_profile_setting
20261206100000_promotion_daily_frequency
20261207100000_flutterwave_only_customer_checkout
restore_supplier_listing_retail_price_column
restore_supplier_listing_retail_price_rpc
product_delivery_information
```

## Duplicate local version prefixes

The following prefixes are used by more than one local SQL file. Supabase migration versions must be unique; resolve these only after confirming which versions have been applied and whether files were renamed or split.

- `202611030001`: `customer_addresses`, `product_image_gallery`
- `20261103170000`: `harden_admin_policy_helper`, `shopmore_customer_preferences`, `shopmore_saved_items`
- `20261203130000`: `fix_homepage_hero_admin_helper`, `restore_legacy_homepage_heroes`
- `20261205120000`: `flash_text_overlay_settings`, `linkedin_social_profile_setting`

## Safety rules until reconciliation is complete

1. Do not run `supabase db push` against production.
2. Do not rename historical migration files or change their version prefixes based only on filename comparisons.
3. Do not replay migrations because a name differs between local files and production history.
4. Do not mark migrations as applied manually to silence CLI differences.
5. Compare SQL contents and actual schema objects before deciding whether a local migration is already represented in production.
6. Validate any proposed migration on a disposable development database before production rollout. Creating a Supabase branch may incur compute charges and requires owner approval.
7. Keep production data and payment flows untouched during this reconciliation.

## Related code review

The separate draft PR #594 contains a proposed customer RLS/index optimization migration. It is not safe to apply that migration to production until this reconciliation and isolated validation are complete.


## First semantic reconciliation pass (read-only)

The following checks compared selected local SQL effects with live catalog objects. These checks establish object presence only; they do not prove that every constraint, policy, trigger, grant, or function body matches the local SQL.

### Strongly matching feature aliases

| Local migration file | Production history entry | Live catalog evidence | Assessment |
|---|---|---|---|
| `20261103130000_discount_codes_and_redemptions` | `shopmore_coupon_codes_and_redemptions` | `discount_codes`, `discount_redemptions`, `apply_discount_code` exist | Likely same feature under a renamed history label; compare full definitions before treating as reconciled |
| `20261103150000_store_settings` | `shopmore_store_settings` | `store_settings` exists | Likely alias; verify columns, constraints and RLS |
| `20261103230000_product_reviews` | `product_star_reviews` | `product_reviews`, `refresh_product_review_rating` exist | Likely alias; verify trigger and policies |
| `20261105014500_seller_marketplace_flutterwave` | `shopmore_seller_marketplace_flutterwave` | seller tables and payment/commission functions exist | Likely alias; verify all constraints and function bodies |
| `20261106190000_promotion_popup_settings` | `add_store_promotion_popup_settings` | `store_settings` exists | Likely alias; verify the popup columns |
| `202612020001_product_brands` | `add_product_brands` | `products.brand` exists | Column present |
| `20261202133000_delivery_locations_and_city_rates` | `add_delivery_locations_and_city_rates` | `orders.delivery_location` and location-aware update function exist | Core objects present; verify history table, triggers and policy definitions |
| `20261205120000_flash_text_overlay_settings` | `20261205120000_flash_text_overlay_settings` | both flash-text columns and daily frequency columns exist | Objects present |
| `20261205120000_linkedin_social_profile_setting` | `20261205120000_linkedin_social_profile_setting` | `store_settings.social_linkedin_url` exists | Column present |
| `20261206100000_promotion_daily_frequency` | `20261206100000_promotion_daily_frequency` | popup and flash-text daily frequency columns exist | Columns present |
| `20261207100000_flutterwave_only_customer_checkout` | `20261207100000_flutterwave_only_customer_checkout` | enforcement function exists | Function present; verify trigger attachment and definition |

### Items requiring further investigation

- **Customer account deletion:** local migration `20261202160000_customer_account_deletion` has no exact production-history name. Its expected `public.delete_shopmore_customer_account` and `private.delete_shopmore_customer_account` functions were not found in the live catalog query. Do not assume this feature is deployed; inspect the complete migration and current account-deletion API before deciding whether it is a missing production feature or an obsolete migration.
- **Product variant old price:** two local files with different version prefixes both add `product_variants.old_price`, but their constraints differ. The live database has `product_variants_old_price_nonnegative` (the weaker non-negative check), matching the later file's constraint name. The stronger earlier-file check `old_price = 0 OR old_price > price` was not found. Do not add the stronger check without validating existing data and intended sale-price semantics.
- **Supplier retail storefront publishing:** local migration `20261208120000_supplier_retail_storefront_publishing` expects trigger helper functions `trigger_sync_supplier_listing_to_storefront` and `trigger_sync_supplier_products_for_account`; neither was found by the live catalog query. The retail-price column and selected RPCs do exist. Inspect actual trigger definitions and migration ordering before treating this as complete.
- **Supplier auto-publish admin controls:** both principal RPCs named in the local migration exist in production, but function bodies, grants, and trigger/policy wiring have not yet been compared.

### Next verification needed

1. Compare complete function definitions, trigger attachments, RLS policies, constraints, indexes and grants for each likely alias.
2. Inspect the customer-deletion route and local migration as a single feature to determine whether the missing functions are still called by the application.
3. Resolve the two old-price migration files and their distinct constraints without changing production data.
4. Inspect supplier listing trigger wiring and its migration history.
5. Only after the above, prepare a reviewed migration reconciliation plan. No production DDL has been run in this pass.


## Second semantic pass: confirmed production gaps

These checks used the live PostgreSQL catalog and migration history (read-only).

### Customer account deletion is not deployed and cannot currently complete

- The API route `api/account.js` calls `/rest/v1/rpc/delete_shopmore_customer_account`.
- The local migration `20261202160000_customer_account_deletion.sql` is absent from the production migration history.
- Neither `public.delete_shopmore_customer_account(uuid)` nor `private.delete_shopmore_customer_account(uuid)` exists in the live function catalog.
- The migration's required FK changes are also absent. Live constraints still use `ON DELETE RESTRICT` for the customer identity references in orders, discount redemptions, admin notes, payment verification/rejection, inventory adjustments, delivery history, refunds, and status history. The local migration expects these to become nullable with `ON DELETE SET NULL`.
- Consequently, the current customer account deletion endpoint is not production-ready. Even if the missing RPC were added alone, the existing restrictive foreign keys would still prevent safe identity deletion in relevant cases.

**Required repair:** reconcile the existing migration history first, then apply a reviewed migration that performs the FK/nullability changes and creates the service-role-only transactional deletion function together. Verify profile deletion behavior, auth-user cascade behavior, seller protection, open-order protection, anonymisation, and retained financial/audit records. Do not expose the destructive function to anon/authenticated roles.

### Supplier retail storefront synchronization is only partially present

- Production has `public.sync_supplier_listing_to_storefront(uuid)`.
- Production does **not** have `public.trigger_sync_supplier_listing_to_storefront()`, `public.trigger_sync_supplier_products_for_account()`, or `public.sync_supplier_listing_stock_from_storefront()`.
- The live trigger inventory for `supplier_product_listings`, `seller_accounts`, and `products` contains no retail-storefront synchronization triggers. Existing seller triggers cover timestamps and the manual verification gate only.
- Production history contains `supplier_approval_storefront_sync`, and the local `20261208143000_supplier_approval_storefront_sync.sql` explicitly invokes the sync function from the admin moderation RPC. That approval-time sync path is distinct from automatic synchronization on listing edits, supplier eligibility changes, and storefront stock changes.
- The local `20261208120000_supplier_retail_storefront_publishing.sql` contains those missing trigger functions and trigger definitions, but its exact migration name is absent from production history.

**Required repair:** verify the live definitions and grants of the existing sync and moderation RPCs, then reconcile/apply the missing trigger wiring as a separate reviewed migration. Validate that supplier edits update the retail product, ineligible/expired suppliers are hidden, and stock changes synchronize without recursive update loops. Do not insert or alter live products during this audit.

## Confirmed vs. unconfirmed

- Confirmed by live catalog: missing customer-deletion RPCs and required FK semantics; missing supplier sync trigger functions and trigger attachments.
- Confirmed by migration history: the local customer-deletion migration and supplier retail storefront publishing migration are not recorded under their exact local names.
- Not yet established: whether these were intentionally superseded by differently named production migrations, or were simply never deployed. Full semantic review of the historical migrations and current function bodies is still required.
- No production DDL, data updates, auth-user deletion, supplier listing edits, or checkout/payment actions were performed.

## Third security pass: anonymous-access and overlapping-policy classification (read-only)

The Supabase security/performance advisors currently report 19 anonymous-access findings and five multiple-permissive-policy findings. These are not all confirmed data exposures. The live policy and privilege catalog was inspected to classify them before changing access.

### Anonymous-access findings: policy and grant context

- **Customer addresses, messages, and seller finance tables:** their relevant policies are scoped to authenticated, and direct anon SELECT privileges were not present for customer addresses or messages. The advisor warning alone does not establish anonymous row access.
- **Broadcasts:** the only listed SELECT policy is broadcasts_admin_read for authenticated, with private.is_admin(); it is not a public-read policy.
- **Human-AI-Created tables:** listed policies use authenticated and owner checks based on (select auth.uid()); no public-read policy was found in this inspection.
- **Homepage hero banners:** homepage_hero_public_read deliberately exposes only active banners within their start/end window to anon and authenticated; admin management remains behind private.is_admin().
- **Product reviews:** the public SELECT policy exposes only rows with status = 'approved'.
- **Products:** the anonymous SELECT policy exposes active products and checks seller eligibility for seller-owned products. Public product browsing is intentional. However, anon has broad table-level privileges in the current grants catalog; RLS still blocks writes unless an applicable write policy allows them. Review grants separately and reduce them to required operations as a dedicated hardening change, not by changing storefront behavior blindly.
- **Storage:** the private Human-AI-Created bucket is marked private and its policies scope access to the authenticated user's folder. The hero-banner and product-image buckets are public for storefront display. The profile-avatar bucket is also public; confirm that users are told avatar images are publicly retrievable and avoid storing private documents there.
- **Seller accounts:** a public-active SELECT policy exists, but direct anon and authenticated table SELECT privileges were both false in the inspected privilege check. Therefore that policy was not shown to be reachable through the Data API in the current grants state. Importantly, the table contains sensitive operational columns (Flutterwave customer email/plan identifiers, business address, identity/bank verification references, and bank-account last four digits). Do not grant broad SELECT on this base table. If public seller profile display is required, expose a narrow view/RPC with only public business fields and suitable security-invoker/authorization behavior.

The Supabase anonymous-access advisor should therefore be treated as a review queue, not as proof that every flagged table is publicly readable. Anonymous Auth users may use the authenticated database role, so every authenticated policy still needs a per-user ownership/admin predicate. The inspected customer-owned policies generally include such predicates.

### Multiple permissive policy findings

- **messages:** messages_customer_read and messages_self_read have identical SELECT predicates (user_id = auth.uid() OR private.is_admin()). One is redundant and is a low-risk consolidation candidate after confirming no external migration or client depends on policy names.
- **homepage_hero_banners:** admin ALL plus time-windowed public SELECT are intentionally different access paths; retain both semantics.
- **order_items:** customer/admin order ownership and seller ownership are distinct read paths; retain both.
- **products:** general active-product/admin/seller visibility plus seller-own visibility overlap for seller rows. Consolidation may be possible, but only after checking the full policy history and tests.
- **seller_accounts:** public-active and own-account policies overlap for active sellers. The base table contains sensitive columns, so the key requirement is not to grant public table SELECT; public profile needs should use a narrow projection.

### Additional hardening items

- Leaked-password protection is disabled in Supabase Auth. Enable it in Auth security settings after checking the current signup/password-reset behavior and communicating any user-facing password rejection changes. This is an Auth configuration change, not a SQL migration.
- All 57 public tables in the inspected inventory had RLS enabled. This is a positive baseline, but it does not prove the policies are correct or that views/functions/grants are safe.
- The current read-only inspection did not change grants, policies, storage buckets, Auth settings, or user data.

### Recommended repair order

1. Review and narrow public Data API grants for tables such as products and orders, while preserving required storefront reads and backend write paths.
2. Keep seller_accounts base-table SELECT ungranted to public roles; create a minimal public seller projection only if the storefront needs it.
3. Remove the exact duplicate messages_self_read policy only in a reviewed migration, retaining the equivalent customer/admin policy.
4. Review products policy overlap and tests before consolidating; do not change homepage or order-item policies without a concrete benefit.
5. Coordinate enabling leaked-password protection as a separate Auth configuration change.
6. Re-run Supabase advisors and endpoint-level authorization tests after each isolated change.
## Fourth security pass: ShopMore API and table-grant trace (read-only)

### Backend access model

- `api/_supabase.js` uses the Supabase service-role key by default for `supa(path, options, true)`. User-facing protected routes separately validate the bearer token through Supabase Auth (`currentUser` / `requireUser`); admin routes additionally use the configured server-side email allowlist.
- `api/products.js` is a public GET endpoint. It reads active products, supplier listing eligibility, product variants, promotions, and paid-order item data to calculate aggregate product sales counts. It returns catalogue data and aggregate counts, not raw order rows.
- `api/account.js` checks the signed-in user's open orders and seller account before attempting account deletion. Its seller-account lookup is a service-role API request, not a browser direct-table request.
- Supplier application, supplier subscription/listings/orders, B2B catalogue/orders, and admin supplier verification/settlement endpoints also use the server-side helper. Admin routes perform server-side admin checks.
- The repository search for direct browser Supabase table queries did not find `.from('orders')` or `.from('products')` usage. Supplier-facing HTML pages do initialize the Supabase client, so a complete client-side SDK audit remains required before changing authenticated grants.

### Live table grants and RLS

Privilege metadata shows `anon` currently has broad table privileges (SELECT, INSERT, UPDATE, DELETE, plus REFERENCES/TRIGGER/TRUNCATE) on `orders`, `order_items`, `products`, and `profiles`. `authenticated` has similarly broad grants on these tables. RLS is enabled, and the inspected policies currently show:

- `orders`: authenticated SELECT only for the owner or admin; no anon policy was listed.
- `order_items`: authenticated SELECT only through customer/admin order ownership or seller ownership; no anon policy was listed.
- `profiles`: authenticated SELECT only for the owner or admin; no anon policy was listed.
- `products`: anon SELECT only for active products with seller eligibility; authenticated SELECT for admin, seller-owned rows, or active eligible products. Authenticated INSERT/UPDATE/DELETE policies are admin-only.
- `seller_accounts`: no direct anon or authenticated SELECT grant was found in the privilege check, despite a policy that would otherwise permit public seller profile fields. Do not grant broad SELECT on this sensitive base table.

### Security conclusion and safe repair direction

The broad grants on orders, order_items, and profiles are excessive relative to their current RLS policies and the server-side service-role API architecture. This is a confirmed least-privilege hardening opportunity, but no grants were changed in this pass. The public catalogue still needs anonymous SELECT on products; it does not need anonymous write privileges. Authenticated product writes are currently restricted by admin-only RLS policies, but grants should still be narrowed.

Before applying a grants migration, complete a browser-side audit of the supplier HTML SDK initialization and any Realtime subscriptions, then test public catalogue reads, customer checkout/order creation, order tracking, customer order history, seller product/order pages, admin product management, and supplier marketplace pages. Server-side service-role calls will not be broken by removing direct anon/authenticated write grants, but direct browser SDK usage must be accounted for.

Suggested isolated migration (not yet created or applied): revoke anon and authenticated INSERT/UPDATE/DELETE/TRUNCATE/REFERENCES/TRIGGER on orders and order_items; revoke anon write privileges on products while retaining anon SELECT; revoke authenticated product INSERT/UPDATE/DELETE only if browser admin writes are confirmed absent; and remove anon table privileges on profiles. Keep authenticated owner-scoped SELECT for orders/order_items/profiles only if direct browser reads are actually required; otherwise move reads through authenticated server endpoints and revoke direct table SELECT too. Do not grant seller_accounts SELECT.

No production grants, policies, rows, Auth settings, storage objects, or application code were changed during this pass.
## Fifth security pass: browser client audit and draft anonymous-grant migration

### Browser-side access audit

Inspected all seven pages that initialize the Supabase browser client: seller-dashboard.html, supplier-listings.html, supplier-orders.html, supplier-application.html, seller-settings.html, seller-messages.html, and wholesale.html. Repository-wide searches found no direct browser `.from(...)`, `.rpc(...)`, or Realtime `postgres_changes` subscriptions against orders, order_items, products, profiles, or seller_accounts. The supplier listings page uses Supabase Storage directly for product-image uploads and public URLs; that Storage flow is separate and must remain functional.

Application API routes use api/_supabase.js, whose default `supa()` path uses the service-role key. Protected endpoints validate the caller's bearer token through Supabase Auth and use requireUser/requireAdmin before performing service-role operations. The browser pages use the anon/publishable key for Auth session management and Storage.

### Draft migration added (branch only)

`supabase/migrations/20261208170000_restrict_anonymous_table_grants.sql` removes all direct anon table privileges on orders, order_items, and profiles; removes anon write-capable privileges on products; and explicitly retains anon SELECT on products for the public catalogue. It does not alter authenticated grants, RLS policies, seller_accounts grants, Storage buckets/policies, or service-role access.

`test/anonymous-grants-hardening.test.js` adds static checks for the migration's intended grant changes and transaction boundaries. These tests have not yet been executed in CI or against a disposable database.

### Product-policy dependency verified

The live product RLS policy references seller_accounts to check supplier eligibility. A follow-up privilege query confirmed that anon and authenticated have **column-level SELECT only** on seller_accounts.user_id, seller_status, subscription_status, and current_period_end; neither role has table-level SELECT. The original seller marketplace migration explicitly grants those four columns. The live seller_accounts_public_active RLS policy restricts visible rows to active, subscribed suppliers with a future current_period_end. This is a deliberate, narrow policy dependency, not a missing grant. The new anonymous-grant migration does not revoke or modify these column grants.

The catalogue policy is therefore structurally supported by the live grants/RLS configuration. An actual anon-key REST smoke test is still recommended to confirm end-to-end behavior, but there is no evidence justifying a SECURITY DEFINER helper or broad seller_accounts grant.

The migration is intentionally limited to anon grants. Authenticated write privileges are left unchanged because although the inspected application pages showed no direct table mutations, the complete site may contain other client-side behavior and the live migration history still requires reconciliation.

No production grants, policies, data, Auth settings, or Storage configuration were changed. Do not apply this migration until migration history is reconciled and anon/authenticated API smoke tests pass.

### Read-only anonymous-role simulation

Ran read-only production SQL inside transactions using `SET LOCAL ROLE anon` and rolled each transaction back. Results:
- `public.products` active catalogue rows visible: 498.
- `public.seller_accounts` rows visible through the narrow column grants and active-supplier RLS policy: 2.
- `orders`, `order_items`, and `profiles` returned zero rows to anon under their current RLS policies.
- `SELECT * FROM public.seller_accounts` failed with permission denied, confirming that anonymous users cannot read the full supplier record.
- A limited select of the four explicitly granted supplier columns succeeded and returned only eligible supplier rows.

This verifies the key policy dependency without exposing private supplier columns. The proposed grant migration is consistent with these observations: it preserves the four seller_accounts column grants and public product SELECT while removing unnecessary anon table privileges from customer/order tables and anonymous product writes. This is a role simulation against production metadata/data, not a live HTTP request with the public anon key; a real REST/browser request remains an optional final integration check.


### Final privilege review — PostgreSQL MAINTAIN privilege

A direct ACL inventory exposed an additional privilege on the four reviewed tables: the `anon` role also had PostgreSQL's `MAINTAIN` privilege. The initial draft product revoke listed the familiar DML/DDL privileges but did not explicitly cover this newer privilege. The draft migration has therefore been tightened to `REVOKE ALL PRIVILEGES ON public.products FROM anon`, followed by an explicit `GRANT SELECT` for catalogue reads. The customer/order/profile revokes already use `ALL PRIVILEGES`.
