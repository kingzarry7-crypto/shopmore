# ShopMore production migration reconciliation

**Status:** Investigation only. No production schema, migration ledger, data, grants, or policies were changed.

## Snapshot

- Supabase project: `shopmore` (`rsywqilmggkbnjektivp`)
- Production migration ledger entries observed: 94
- Repository migration SQL files observed on main: 89
- Local duplicate migration-version prefixes: 4
- Production ledger entries without a unique local filename match: 13
- Local files without exactly one production-ledger match by filename: 7

The repository filenames and production migration ledger are not currently a safe, one-to-one migration history. Do not run `supabase db push`, replay migrations, rename historical files, or apply a migration based only on the local filenames until this reconciliation is completed.

## Duplicate local version prefixes

- `202611030001`: `202611030001_customer_addresses.sql`, `202611030001_product_image_gallery.sql`
- `20261103170000`: `20261103170000_harden_admin_policy_helper.sql`, `20261103170000_shopmore_customer_preferences.sql`, `20261103170000_shopmore_saved_items.sql`
- `20261203130000`: `20261203130000_fix_homepage_hero_admin_helper.sql`, `20261203130000_restore_legacy_homepage_heroes.sql`
- `20261205120000`: `20261205120000_flash_text_overlay_settings.sql`, `20261205120000_linkedin_social_profile_setting.sql`

Supabase migration filenames require unique version identifiers. These collisions must be resolved against the actual production ledger, not by inventing replacement timestamps.

## Production ledger entries without a unique local filename match

- `20261004000549` — `shop_more_initial_schema`
- `20261004073533` — `harden_shopmore_function_execute`
- `20261004080123` — `add_store_contact_and_newsletter`
- `20261004094206` — `ensure_product_images_bucket`
- `20261004102022` — `fix_public_store_form_access`
- `20261102204421` — `shopmore_private_owner_admin_allowlist`
- `20261102235439` — `grant_anon_execute_is_admin_policy_helper`
- `20261103221329` — `product_star_reviews`
- `20261114083608` — `human_ai_created_private_mvp_schema`
- `20261202192717` — `move_admin_helper_to_private_schema`
- `20261208101719` — `restore_supplier_listing_retail_price_column`
- `20261208102256` — `restore_supplier_listing_retail_price_rpc`
- `20261208113405` — `product_delivery_information`

These entries need to be matched to the original SQL source or reconstructed from an authoritative deployment artifact and compared against the live schema. Do not synthesize replacement SQL from the migration name.

## Local migration files without exactly one production-ledger match

- `20261103130000_discount_codes_and_redemptions.sql` — no matching production migration name
- `202612010002_customer_preference_defaults.sql` — no matching production migration name
- `202612040001_product_variant_old_price.sql` — no matching production migration name
- `20261204100000_product_variant_old_price.sql` — no matching production migration name
- `20261207120000_customer_profile_cover_photos.sql` — no matching production migration name
- `20261208000200_supplier_auto_publish_admin_controls.sql` — no matching production migration name
- `20261209110000_product_review_invitations.sql` — no matching production migration name

## Safe reconciliation sequence

1. Export the production migration ledger and the complete SQL source for every applied migration from the authoritative source-control or deployment history.
2. Match each production version to its exact SQL file using content and schema effects, not timestamps alone.
3. Identify local-only migrations and determine whether they are unapplied, superseded, or represented by a differently named production migration.
4. Reconcile the repository filenames so each applied migration has exactly one canonical local file with the production version.
5. Restore missing historical migration SQL from trusted history; never fabricate it.
6. Validate the reconciled migration directory against a disposable database before any production push. Creating a Supabase development branch can incur hourly charges, so obtain cost approval first.
7. Only after the migration ledger and schema agree, add new migrations and schedule any production application separately.

## Current live database findings

The live Supabase advisor returned these warning groups at the time of this audit:

- Anonymous-access policy warnings across 19 resources. These require policy-by-policy access review; the warning alone does not prove exposure.
- Leaked-password protection disabled.
- 11 RLS initialization-plan performance warnings.
- One duplicate index warning on `public.messages`.
- Five multiple-permissive-policy warnings.

All 63 public tables returned by the table inventory had RLS enabled. This does not by itself prove that each policy or column grant is correct.

## Explicit non-actions

- No migrations were applied.
- No production SQL, RLS policies, grants, or indexes were changed.
- No customer, order, payment, or supplier records were modified.
- No paid Supabase branch or project was created.
