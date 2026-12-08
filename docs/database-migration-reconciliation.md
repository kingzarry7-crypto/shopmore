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
