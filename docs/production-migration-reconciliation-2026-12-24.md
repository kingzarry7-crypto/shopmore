# ShopMore production migration reconciliation

**Status:** Ongoing. Four narrowly scoped production migrations were applied and verified on 2026-12-24: the review-invitations table, RLS initialization-plan cleanup, duplicate unread-index removal, and multiple-permissive SELECT policy consolidation. Historical migration reconciliation remains incomplete. These changes affected schema, policies, and an index only; no customer, order, payment, or supplier records were modified.

## Fresh production ledger comparison — 2026-12-27

A fresh read-only comparison was run against the live Supabase migration ledger and the current `main` branch migration directory.

- Production ledger: **100** migration records.
- Repository: **95** SQL migration files.
- Local files matched to a production record by normalized migration name: **81**.
- Local files without a name match in the production ledger: **14**.
- Production ledger records without a local filename match: **19**.
- Local duplicate timestamp-prefix groups: **4** (the groups listed below remain).

A name match does **not** mean the local filename timestamp matches the production version. Several files map to a different production version; use the ledger's version only after the SQL content is verified. The comparison is read-only and no migration tracking or schema was changed.

The 14 local files without a ledger name match are:
- `20261103130000_discount_codes_and_redemptions.sql`
- `20261103150000_store_settings.sql`
- `20261103230000_product_reviews.sql`
- `20261105014500_seller_marketplace_flutterwave.sql`
- `20261106190000_promotion_popup_settings.sql`
- `202612010002_customer_preference_defaults.sql`
- `202612020001_product_brands.sql`
- `20261202133000_delivery_locations_and_city_rates.sql`
- `202612040001_product_variant_old_price.sql`
- `20261204100000_product_variant_old_price.sql`
- `20261207120000_customer_profile_cover_photos.sql`
- `20261208000200_supplier_auto_publish_admin_controls.sql`
- `20261225090000_social_facebook_youtube_settings.sql`
- `202612260001_size_advisor_product_charts.sql`

The 19 production records without a local filename match are:
- `20261004000549` — `shop_more_initial_schema`
- `20261004073533` — `harden_shopmore_function_execute`
- `20261004080123` — `add_store_contact_and_newsletter`
- `20261004094206` — `ensure_product_images_bucket`
- `20261004102022` — `fix_public_store_form_access`
- `20261102204421` — `shopmore_private_owner_admin_allowlist`
- `20261102235439` — `grant_anon_execute_is_admin_policy_helper`
- `20261103121454` — `shopmore_store_settings`
- `20261103221329` — `product_star_reviews`
- `20261105020920` — `shopmore_seller_marketplace_flutterwave`
- `20261106222450` — `add_store_promotion_popup_settings`
- `20261114083608` — `human_ai_created_private_mvp_schema`
- `20261202121621` — `add_product_brands`
- `20261202132228` — `add_delivery_locations_and_city_rates`
- `20261202192717` — `move_admin_helper_to_private_schema`
- `20261208101719` — `restore_supplier_listing_retail_price_column`
- `20261208102256` — `restore_supplier_listing_retail_price_rpc`
- `20261208113405` — `product_delivery_information`
- `20261226171750` — `add_product_size_charts`

## Follow-up schema audit — 2026-12-27

The unmatched-name files were checked against the live production schema and migration ledger. A filename not matching the ledger does not automatically mean the feature is absent: several are historical local filenames whose production migration was recorded under a different name.

### Confirmed present in production under alternate migration names

- Coupon tables and `apply_discount_code` exist; the production ledger records `shopmore_coupon_codes_and_redemptions`, not the local `discount_codes_and_redemptions` filename.
- `store_settings` exists; the ledger records `shopmore_store_settings`.
- `product_reviews` and `refresh_product_review_rating` exist; the ledger records `product_star_reviews`.
- Seller marketplace tables and subscription/commission objects exist; the ledger records `shopmore_seller_marketplace_flutterwave`.
- Promotion popup columns exist; the ledger records `add_store_promotion_popup_settings`.
- `products.brand` exists; the ledger records `add_product_brands`.
- Delivery-location columns and the location-aware delivery function exist; the ledger records `add_delivery_locations_and_city_rates`.
- `profiles.cover_url` exists; the ledger records `add_customer_profile_cover_url`.
- `products.size_chart` exists; the ledger records `add_product_size_charts`.
- Supplier listing functions and tables exist, with later supplier catalogue and retail-publishing migrations in the production ledger. The local `supplier_auto_publish_admin_controls` file must not be replayed blindly over these later implementations.

### Confirmed discrepancies needing separate review

- Facebook and YouTube social URL columns are absent from production `store_settings`, and the corresponding local migration is not in the production ledger. The current admin settings API/UI references both fields. This is a real schema mismatch; do not remove this migration as an obsolete duplicate.
- The customer preference defaults migration is not represented by a same-purpose production ledger entry. A read-only check found 6 of 12 profiles missing at least one of the seven preference keys in that migration. The `profiles.preferences` column itself exists. Do not backfill production profiles without a separately approved migration.
- Product-variant `old_price` exists in production with only `product_variants_old_price_nonnegative`. Neither local old-price migration is in the ledger. The first local file adds a stricter, differently named check; the second has a malformed PL/pgSQL block terminator (`end; $;`). Neither should be replayed. Preserve the production constraint as observed.
- The production ledger has later supplier implementations; the old local supplier auto-publish migration is not safe to treat as the canonical current implementation without a function-definition comparison.

### Safety

This was a read-only audit. No SQL migration was applied, no customer profile was updated, and no production data or schema was changed.

## Current snapshot

- Supabase project: `shopmore` (`rsywqilmggkbnjektivp`), region `eu-west-1`, PostgreSQL 17.
- Production migration ledger entries after the current fixes: **98**.
- Repository migration SQL files on the cleanup branch: **92**.
- Exact filename matches between production and repository: **6**.
- One-to-one matches by migration-name suffix: **80 total** (the 6 exact matches are included).
- Production ledger entries with no one-to-one local suffix match: **18**.
- Local migration files with no one-to-one production suffix match: **12**.
- Local duplicate timestamp-prefix groups: **4**.

A suffix match is a useful lead, not proof that SQL contents are identical. The original applied SQL or a trusted deployment artifact must still be compared before changing historical filenames or migration tracking.

## Production migration entries without a local one-to-one suffix match

- `20261004000549` — `shop_more_initial_schema`
- `20261004073533` — `harden_shopmore_function_execute`
- `20261004080123` — `add_store_contact_and_newsletter`
- `20261004094206` — `ensure_product_images_bucket`
- `20261004102022` — `fix_public_store_form_access`
- `20261102204421` — `shopmore_private_owner_admin_allowlist`
- `20261102235439` — `grant_anon_execute_is_admin_policy_helper`
- `20261103121454` — `shopmore_store_settings`
- `20261103221329` — `product_star_reviews`
- `20261105020920` — `shopmore_seller_marketplace_flutterwave`
- `20261106222450` — `add_store_promotion_popup_settings`
- `20261114083608` — `human_ai_created_private_mvp_schema`
- `20261202121621` — `add_product_brands`
- `20261202132228` — `add_delivery_locations_and_city_rates`
- `20261202192717` — `move_admin_helper_to_private_schema`
- `20261208101719` — `restore_supplier_listing_retail_price_column`
- `20261208102256` — `restore_supplier_listing_retail_price_rpc`
- `20261208113405` — `product_delivery_information`

These are not automatically missing schema changes. Several corresponding tables or columns exist in production under later or differently named migrations. Their original SQL still needs to be recovered from authoritative history.

## Local migration files without a one-to-one production suffix match

- `20261103130000_discount_codes_and_redemptions.sql`
- `20261103150000_store_settings.sql`
- `20261103230000_product_reviews.sql`
- `20261105014500_seller_marketplace_flutterwave.sql`
- `20261106190000_promotion_popup_settings.sql`
- `202612010002_customer_preference_defaults.sql`
- `202612020001_product_brands.sql`
- `20261202133000_delivery_locations_and_city_rates.sql`
- `202612040001_product_variant_old_price.sql`
- `20261204100000_product_variant_old_price.sql`
- `20261207120000_customer_profile_cover_photos.sql`
- `20261208000200_supplier_auto_publish_admin_controls.sql`

These files require schema-effect comparison. A live table or column existing does not establish which SQL file created it.

## Duplicate local timestamp prefixes

- `202611030001`: `customer_addresses`, `product_image_gallery`
- `20261103170000`: `harden_admin_policy_helper`, `shopmore_customer_preferences`, `shopmore_saved_items`
- `20261203130000`: `fix_homepage_hero_admin_helper`, `restore_legacy_homepage_heroes`
- `20261205120000`: `flash_text_overlay_settings`, `linkedin_social_profile_setting`

Supabase migration versions must be unique. These collisions should be corrected only after mapping each file to its actual production migration version and confirming the SQL source. Do not invent replacement timestamps or replay old files.

## Production fix completed: product review invitations

The API `api/_review-invitations.js` reads and writes `public.product_review_requests`, but the table did not exist in production during the audit. The related feature test and local migration were present, so this was a real production schema gap.

Applied migration:
- Production version: `20261224223134`
- Name: `product_review_invitations`
- Repository source on this branch: `supabase/migrations/20261224223134_product_review_invitations.sql`

Read-only verification after applying:
- Table exists.
- RLS is enabled.
- `anon` and `authenticated` have no SELECT privilege.
- `service_role` has SELECT and INSERT.
- Status index exists.
- Migration ledger contains version `20261224223134`.

The corresponding test now references the canonical migration filename. No customer records were modified.

## Product variant old-price migration discrepancy

Production has `public.product_variants.old_price` and a check constraint named `product_variants_old_price_nonnegative`. The repository has two local migrations for this field:
- `202612040001_product_variant_old_price.sql`
- `20261204100000_product_variant_old_price.sql`

The second file contains a malformed dollar-quoted block terminator (`$;` instead of `$$;`) in the inspected content. The first file adds a different, stricter check constraint. Production currently has only the nonnegative constraint observed in the schema query. Do not replay either file until the original production DDL is recovered and the intended constraint is confirmed. These two files also need consolidation so a local reset does not run duplicate, conflicting changes.

## Other live schema checks

The live database contained these objects/columns when checked:
- `discount_codes`, `discount_redemptions`, `store_settings`, `product_reviews`
- `seller_accounts`, `seller_subscription_invoices`, `seller_subscription_payments`, `seller_commissions`
- `orders.coupon_code`, `orders.discount_amount`, `orders.delivery_location`
- `profiles.preferences`, `profiles.cover_url`, `products.brand`
- `store_settings.popup_*` columns and supplier wholesale catalogue tables
- `apply_discount_code`, `refresh_product_review_rating`, `save_supplier_product_listing`, `update_order_delivery_with_location_and_history`

The review-invitation table was the notable missing table found in the inspected set and is now created. These checks are schema existence checks, not complete functional acceptance tests.

## Current Supabase advisor findings

The latest warning-level advisor snapshot (refreshed after the four production migrations) returned only:
- Leaked-password protection disabled (one Auth configuration warning).

The latest snapshot no longer reports anonymous-access policy warnings, RLS initialization-plan warnings, the duplicate `public.messages` index warning, or multiple-permissive-policy warnings. This is an advisor snapshot, not a substitute for end-to-end role/access tests.

All 63 public tables in the earlier inventory had RLS enabled. This does not prove each policy or column grant is correct.


## Current anonymous sign-in configuration decision

The application repository has no `signInAnonymously` call, and a read-only count of `auth.users` found 0 anonymous users and 12 permanent users. The current ShopMore sign-in flow therefore does not appear to rely on anonymous Auth accounts.

The latest Supabase warning report no longer includes the anonymous-sign-in-related findings. The connector does not expose the Auth provider settings, so the dashboard toggle itself has not been independently inspected or changed from this workflow.

Do not delete or alter the existing `anon` role policies. They provide intentional public storefront, product, seller and homepage reads and are separate from anonymous Auth accounts.

Leaked-password protection is still reported as disabled. The ShopMore Supabase organization is confirmed to be on the **Free** plan. Supabase documents this feature as available on the Pro plan and above, so the warning cannot be cleared on the current plan without upgrading. No upgrade has been initiated. Free-plan password controls (minimum length and required character types) remain configurable in Auth settings. See [Supabase password security](https://supabase.com/docs/guides/auth/password-security).

## Safe next steps

1. Recover the exact original SQL for the 18 production-only migration records from Git history, deployment logs, or another authoritative source.
2. Compare the 77 suffix matches against original SQL, then map each to its production version. Rename files only after content equivalence is established.
3. Investigate the 12 local-only migrations; determine whether each is obsolete, superseded, or truly unapplied.
4. Resolve the two product-variant old-price files using the production constraint definition and the source history.
5. Consolidate duplicate version prefixes and verify that all migration versions are unique and ordered.
6. Run the complete migration set against a disposable database before considering any further production push. A Supabase development branch can incur hourly charges; obtain approval for any paid branch.
7. Review each anonymous-access policy and multiple-permissive policy with table-specific customer, supplier, and admin access tests before altering them.


## Production RLS performance cleanup completed

Applied production migration:
- Version: `20261224223313`
- Name: `shopmore_rls_initplan_and_duplicate_policy_cleanup`
- Repository source on this branch: `supabase/migrations/20261224223313_shopmore_rls_initplan_and_duplicate_policy_cleanup.sql`

The migration changed only these existing policy predicates to use statement-level `(select auth.uid())` evaluation:
- `customer_addresses` (SELECT, INSERT, UPDATE, DELETE)
- `messages` (customer SELECT and mark-read UPDATE)
- `order_items` (customer/admin SELECT)
- `orders` (customer/admin SELECT)
- `profiles` (self/admin SELECT)
- `saved_items` (customer SELECT)

It removed two redundant SELECT policies:
- `messages_self_read` (same customer/admin predicate as the retained `messages_customer_read`)
- `products_seller_self_read` (seller ownership already included in `products_authenticated_read`)

Post-apply verification confirmed:
- Updated policy definitions are present.
- `order_items_seller_self_read` remains, preserving seller access to their own order items.
- Public catalogue policy and admin product write policies remain.
- The advisor's RLS initialization-plan warnings dropped from 11 to 0.
- The duplicate `messages_unread_idx` was removed by production migration `20261224223354_remove_duplicate_messages_unread_index`; verification confirmed `messages_user_unread_created_idx` remains.
- Multiple permissive policy warnings dropped from 5 to 3. Remaining warnings are for homepage hero banners, order items, and seller accounts; those policies have different purposes and were not merged blindly.


## Multiple-permissive SELECT policy cleanup completed

Production migration:
- Version: `20261224223836`
- Name: `consolidate_multiple_permissive_select_policies`
- Repository source: `supabase/migrations/20261224223836_consolidate_multiple_permissive_select_policies.sql`

Changes made:
- `homepage_hero_banners`: split admin write permissions into INSERT/UPDATE/DELETE policies; retained a public anonymous SELECT policy for currently active banners; added one authenticated SELECT policy that permits currently active banners or admin access (including inactive banners).
- `order_items`: combined customer/admin order visibility and seller-owned item visibility into one SELECT policy.
- `seller_accounts`: separated anonymous public reads of active, subscribed sellers from authenticated reads, which include the seller's own account and the same active public listings.

Read-only verification confirmed the expected policies and predicates are present. Supabase's three multiple-permissive-policy warnings disappeared after this migration. Existing public catalogue access and the admin banner write controls were retained.

## Remaining security/performance work

- Leaked-password protection remains the only warning in the latest warning-level advisor report. The project organization is on the Free plan; Supabase restricts this feature to Pro and above, so it is not actionable without a paid upgrade. No upgrade or Auth setting change was made.
- The ShopMore cleanup branch now requires at least eight characters for email signups and both password-reset flows. Existing email/password login is not blocked by the new minimum, preserving access for customers with older passwords. New-password placeholders and error messages now state the eight-character minimum. A focused regression test covers signup, both reset paths, existing login, and unchanged six-digit phone OTP. CI verification is running; the test-first red state was not captured because the initial test-only CI run was cancelled when the implementation commit advanced the branch.
- The latest advisor report shows zero RLS initialization-plan warnings, zero duplicate-index warnings, and zero multiple-permissive-policy warnings.
- The earlier duplicate-index cleanup retained `messages_user_unread_created_idx` after confirming it was identical to the removed `messages_unread_idx`.

## Explicit non-actions

- No historical production migrations were replayed or renamed in the database.
- No production data, orders, payments, supplier records, or customer records were changed.
- No grants or password-security settings were changed. The explicitly listed RLS policy optimizations, policy consolidation, and duplicate-index removal were applied. RLS policies were changed only by the explicitly listed performance migration.
- The only production schema addition in this pass was the isolated, verified `product_review_requests` table and its status index.


## Duplicate timestamp collision mapping — 2026-12-27

The live production ledger provides unique version candidates for every file in the four duplicate-prefix groups. These mappings are based on matching migration names in the production ledger and the current repository filenames:

| Current local filename | Production ledger version | Ledger name |
|---|---:|---|
| `202611030001_customer_addresses.sql` | `20261103135253` | `customer_addresses` |
| `202611030001_product_image_gallery.sql` | `20261103023319` | `product_image_gallery` |
| `20261103170000_harden_admin_policy_helper.sql` | `20261103124405` | `harden_admin_policy_helper` |
| `20261103170000_shopmore_customer_preferences.sql` | `20261103165948` | `shopmore_customer_preferences` |
| `20261103170000_shopmore_saved_items.sql` | `20261103161512` | `shopmore_saved_items` |
| `20261203130000_fix_homepage_hero_admin_helper.sql` | `20261203111616` | `fix_homepage_hero_admin_helper` |
| `20261203130000_restore_legacy_homepage_heroes.sql` | `20261203121013` | `restore_legacy_homepage_heroes` |
| `20261205120000_flash_text_overlay_settings.sql` | `20261205140021` | `20261205120000_flash_text_overlay_settings` |
| `20261205120000_linkedin_social_profile_setting.sql` | `20261205140022` | `20261205120000_linkedin_social_profile_setting` |

GitHub file history was also inspected for each of these nine files. It confirms the files' historical introduction commits, but does not by itself prove that the current file bytes are identical to the SQL originally applied in production.

**Do not rename these files yet.** Before any rename, compare each current SQL file against the exact historical blob at the commit that introduced it (and any later migration edits) and confirm the matching production migration source/version. Then update migration filenames only in a controlled branch and verify that a clean local migration run orders all versions uniquely. Do not alter the production ledger or replay these already-recorded changes.

This mapping resolves the timestamp ambiguity, not the source-equivalence question. No migration file was renamed or deleted and no production database change was made during this audit.


## Fresh read-only verification — 2026-12-29

The live ShopMore Supabase project was queried again after the 2026-12-28 social-profile migration.

- Live production migration ledger: **103** records.
- Repository migration files on `main`: **98** SQL files.
- Exact filename-to-ledger-name matches: **6**.
- One-to-one suffix-name matches: **84** (includes the 6 exact matches).
- Production ledger records without a one-to-one local suffix match: **19**.
- Local migration files without a one-to-one production suffix match: **14**.
- Duplicate local timestamp-prefix groups: **4** (the same four groups listed above).

This is a metadata comparison, not proof that matched SQL is identical. The live database already contains the current core marketplace, seller/B2B, loyalty/VIP, product variant, review and store-settings structures. The Facebook and YouTube store-profile columns were not present during the earlier focused schema check; verify their current state against the latest migration before relying on those settings.

The root-level admin settings script has been removed on the cleanup branch; the canonical browser asset is `assets/admin-store-settings.js`.

### Safety

This verification was read-only. No production migration was applied, no migration history was rewritten, and no production data or schema was changed.


## Fresh focused verification — 2026-12-29 (continued)

Read-only checks against the live production database confirmed:

- `store_settings.social_facebook_url`, `store_settings.social_youtube_url`, and `store_settings.social_linkedin_url` all exist, are non-null text columns, and default to an empty string. The earlier statement that Facebook and YouTube columns were absent is superseded by this latest check and the production ledger entry `restore_store_social_profile_columns`.
- `profiles.preferences` exists as non-null JSONB, but its live default still contains only `country`, `currency`, `language`, and `orderUpdates`. A current count found **6 profiles** missing at least one of the seven keys in `202612010002_customer_preference_defaults.sql`. No profile was updated.
- `product_variants.old_price` exists as non-null numeric with default 0. Production currently has one of the two local candidate constraints (`product_variants_old_price_nonnegative` or `product_variants_old_price_check`); the check returned a count of **1** across those two names. No production constraint was changed.

### Local old-price migration repair on the cleanup branch

The local file `20261204100000_product_variant_old_price.sql` contained a malformed PL/pgSQL terminator (`end; $;`). It has been corrected to `end $$;` on the cleanup branch, and `test/product-variant-inventory.test.js` now asserts the correct delimiter and rejects the malformed form.

This is a source-file repair only. It has not been applied to production. The two local old-price migrations remain a duplicate historical implementation that must be tested in a clean database before deciding whether to consolidate them.

### Current next actions

1. Resolve the six-profile preference-key gap with an explicit data migration plan and test the defaults against existing customer preference values; do not backfill production profiles as part of this cleanup pass.
2. Compare the two local old-price migration effects and constraints in a disposable PostgreSQL database before consolidating either file.
3. Run ShopMore's Buildkite pipeline and PostgreSQL integration suite. Current GitHub commit statuses show only pending Vercel checks; no Buildkite result is visible.
4. Keep PR #769 unmerged until those validations pass.


## Buildkite validation status — 2026-12-29 (latest cleanup check)

The latest PR #769 Buildkite attempt did not reach checkout or execute any pipeline command. The agent attempted to fetch `refs/heads/769/merge` and then `769/merge`; both refs were unavailable. GitHub pull-request merge refs use the `refs/pull/769/merge` namespace, while the PR source branch is `chore/shopmore-reliability-cleanup`.

This is a Buildkite GitHub pull-request checkout/ref configuration issue, not a ShopMore test failure. Do not change application code or the Buildkite pipeline commands to work around a failure that occurs before the pipeline starts. Do not merge the PR to bypass it.

The cleanup branch is currently 21 commits ahead of `main` and 0 commits behind it. The latest inspected combined status on the previously recorded commit SHA contained a pending Vercel check and legacy CircleCI/Vercel statuses; it did not provide a Buildkite validation result. CircleCI is not an approved ShopMore validation path.

**Validation remains incomplete:** the Node test suite, Cloudflare build, and PostgreSQL integration tests have not been confirmed as passing for the current PR head. Keep PR #769 open and unmerged until Buildkite can check out the PR and those validations complete.

No production database, customer data, payment data, or deployment was changed as part of this checkout investigation.


## Old-price migration source history — 2026-12-29 (continued)

GitHub file history was inspected for both local old-price migrations:

- `202612040001_product_variant_old_price.sql` was introduced in commit `18a42dac197c2d134ae9931411ff9fbdc261f8dc` on 2026-12-04. The commit message describes preserving supplier original prices and supporting variant discounts.
- `20261204100000_product_variant_old_price.sql` was introduced in commit `f13ad7c17c6da5069a24c84de8a716d96a4c3cb8` on 2026-12-04. Its commit history describes adding the missing original-price column and persisting variant original price through supplier/CJ import work.

The files are separate historical additions, not byte-identical copies. Both use `ADD COLUMN IF NOT EXISTS`, but their conditional constraints differ:
- The earlier migration's `product_variants_old_price_check` requires `old_price >= 0` and, when nonzero, `old_price > price`.
- The later migration's `product_variants_old_price_nonnegative` requires only `old_price >= 0`.

The production audit observed exactly one of these candidate constraints, but the exact live constraint definition must be queried before deciding which migration represents production's intended rule. The current storefront/import code consumes `old_price`; the earlier constraint's stricter discount rule may reject data accepted by the later rule. Neither local migration should be removed or replayed based solely on the shared column name.

**Next safe verification:** compare the exact historical file blobs at the introduction commits and inspect the live production constraint definition plus existing variant rows for violations of each candidate rule. Keep this read-only until the intended rule is confirmed. A disposable PostgreSQL test should then execute both migration files in their actual chronological order against representative product/variant fixtures before any local migration consolidation. No production schema or data was changed during this history review.


### Exact live old-price constraint and data check — 2026-12-29

A second read-only production query retrieved the actual constraint definition and checked current variant rows:

- The only matching production constraint is `product_variants_old_price_nonnegative`: `CHECK (old_price >= 0)`.
- No `product_variants_old_price_check` constraint is present.
- Current `product_variants` row count: **2,395**.
- Rows with negative `old_price`: **0**.
- Rows with nonzero `old_price` that would violate the stricter rule (`old_price <= price`): **0**.
- Rows with `old_price > 0`: **0**.

This confirms the live database currently has the later migration's nonnegative-only constraint and no existing rows that violate the stricter candidate rule. It does **not** prove the stricter rule is the desired business rule for future imports, nor that adding it is safe for future supplier pricing. No production constraint or row was modified.
