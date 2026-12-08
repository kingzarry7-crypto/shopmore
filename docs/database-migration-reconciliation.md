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
