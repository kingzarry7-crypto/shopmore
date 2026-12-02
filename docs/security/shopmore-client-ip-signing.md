# ShopMore signed client-IP configuration

The following abuse-limited API routes require a signed client-IP assertion from the Cloudflare Worker:

- `/api/visual-search`
- `/api/support/chat`
- `/api/support/attachment`
- `/api/admin/auth/send-code`

## Required secret

Create one random secret with at least 32 characters (prefer 32 random bytes encoded as hex). Store the exact same value as:

- Cloudflare Worker secret: `SHOPMORE_CLIENT_IP_SECRET`
- Railway API service variable: `SHOPMORE_CLIENT_IP_SECRET`

Do not commit the secret, put it in frontend code, or paste it into chat. Configure it in the Cloudflare Worker and the Railway service that hosts the API. Restart/redeploy the API service and publish the Worker only after both sides have the same secret.

The Worker removes any caller-supplied `x-shopmore-client-ip*` headers and signs the edge-observed `CF-Connecting-IP`, timestamp, HTTP method and request path/query using HMAC-SHA256. The API checks the signature in constant time, validates the IP and rejects assertions older than 60 seconds. Direct requests to the Railway API cannot choose their own rate-limit IP; these four endpoints fail closed when no valid assertion is present.

## Database prerequisites

Before enabling the updated API, apply the committed migrations in chronological order using the project's normal reviewed Supabase migration process:

1. `20261202170000_owner_otp_shared_rate_limit.sql`
2. `20261202180000_shopmore_ai_shared_rate_limit.sql`
3. `20261202190000_harden_manual_transfer_reference_reuse.sql`
4. `20261202200000_atomic_customer_default_address.sql`
5. `20261202210000_atomic_order_creation.sql`
6. `20261202223000_support_attachment_rate_limit.sql`

The last three are part of the broader PR hardening work. Confirm the actual migration history and schema state before applying; do not blindly replay migrations that may already have been applied.

## Safe rollout order

1. Confirm both secrets are configured without displaying their values.
2. Verify the API service can reach the updated Supabase rate-limit RPCs.
3. Apply only migrations that are not already recorded as applied.
4. Deploy the API and Worker together.
5. Verify each protected route through the public Cloudflare hostname, and verify direct API-origin requests to those routes fail closed.
6. Monitor Worker/API errors and rate-limit behavior.

Until both secrets and the required migrations are configured, the protected routes intentionally return HTTP 503 rather than silently trusting spoofable headers or falling back to per-process limits.
