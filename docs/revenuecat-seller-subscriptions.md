# RevenueCat seller subscriptions

RevenueCat is being added as an Android in-app subscription provider for ShopMore sellers. It does not replace Flutterwave web checkout or customer payments for physical goods.

## Required RevenueCat setup

Connect the Google Play app whose package name is `best.shopmore.app`. Configure two auto-renewing subscription products and a seller subscription entitlement. The entitlement identifier must match the one used by the Android client; do not assume the existing Test Store entitlement is the production entitlement.

Map the exact Google Play product IDs to ShopMore plans:

- `REVENUECAT_STARTER_PRODUCT_ID` → `starter` (₦10,000/month)
- `REVENUECAT_PROFESSIONAL_PRODUCT_ID` → `professional` (₦25,000/month)

The Google Play product IDs must be the same exact IDs configured in RevenueCat. Do not use display names as product IDs. These prices reflect the current ShopMore web plan configuration; confirm that the Play Console base plans and regional pricing match before launch.

## Server environment

Set these on the ShopMore API runtime (Railway):

- `REVENUECAT_WEBHOOK_AUTHORIZATION`: a long random secret configured as the RevenueCat webhook Authorization header. Never put it in frontend code.
- `REVENUECAT_STARTER_PRODUCT_ID`: exact Starter product ID.
- `REVENUECAT_PROFESSIONAL_PRODUCT_ID`: exact Professional product ID.

Configure the RevenueCat webhook URL using the verified public Railway API domain:

`https://<SHOPMORE_RAILWAY_API_DOMAIN>/api/revenuecat/webhook`

The domain above is a placeholder, not a live URL. Confirm the actual Railway API domain before saving the webhook. Keep the existing Flutterwave webhook unchanged.

## Event processing

RevenueCat app user IDs must be the authenticated ShopMore Supabase user UUID, not email or a client-generated anonymous ID. The server accepts only configured product IDs and approved, non-suspended seller accounts. The database records event IDs for idempotency and only activates access from server-delivered RevenueCat events. Cancellation and billing-issue events do not immediately revoke access; expiration does, and stale expiration events cannot revoke a newer subscription.

## Remaining client integration

The Android app still needs the RevenueCat Capacitor SDK wired to the signed-in Supabase user UUID, purchase/restore controls in the seller subscription screen, and entitlement refresh on app resume. Use the RevenueCat public SDK key in the app only; never expose the webhook Authorization secret or RevenueCat secret API key.

Do not release paid purchase buttons until the Play Store products, entitlement, webhook, database migration, and Android client are configured and tested with Google Play license testers. Keep Flutterwave web checkout available throughout the rollout.
