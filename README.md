# Shop More — Real Store Starter

Shop More is a production-oriented ecommerce starter for Nigeria. It contains the customer storefront, customer authentication, secure server-side order creation, OPay checkout hooks, an admin dashboard, product image uploads, in-app customer messaging, and email broadcasting hooks.

## Included

- Responsive storefront: home, shop, categories, search, product details, wishlist, cart and checkout.
- Customer login with email/password or phone SMS verification, plus email signup and password reset using Supabase Auth.
- Customer account page with messages, marketing preference and secure order history.
- Server-side order pricing so the browser cannot choose its own price.
- OPay payment creation, status polling and callback verification.
- Pay on delivery option.
- Admin OTP login with server-side admin authorization.
- Admin dashboard for orders, product publishing/editing/hiding, product image upload, customer messages and email broadcasts.
- Supabase Storage bucket for product images.
- Resend batch email broadcast endpoint.
- Node HTTP server with Railway-compatible API routing and SPA routing. The original `/api/*.js` handlers are preserved and mounted by `server.js`.
- Local SVG fallbacks so the storefront still renders when external product images are unavailable.

## Required services

### Supabase

Create a Supabase project and run `supabase/schema.sql` in the SQL editor.

Then enable:

1. Email/password authentication for customer login and signup, plus the password-reset email flow.
2. Phone/SMS authentication with an SMS provider configured in Supabase Auth for phone verification.
3. Storage access for the `product-images` bucket created by the schema.

Supabase Auth supports email/phone OTP and JWT-backed sessions. The application uses the public anon key in the browser and keeps the service-role key server-side.

After your first admin account signs in, add it to `ADMIN_EMAILS`. A configured admin email is automatically promoted to the admin role by the server so Storage admin policies also work.

### OPay

Add the OPay merchant credentials supplied for your checkout product. The code uses the OPay International Payment Create endpoint, status endpoint and callback endpoint.

The OPay public documentation currently describes the e-wallet request as `MWALLET`, with amounts in minor/cent units, and documents production and sandbox create endpoints. The exact supported country, currency and payment method must match what OPay has enabled for your merchant account.

Set:

- `OPAY_MERCHANT_ID`
- `OPAY_PRIVATE_KEY`
- `OPAY_COUNTRY`
- `OPAY_PAY_METHOD`
- `OPAY_MINOR_UNIT`
- `OPAY_EXPIRE_MINUTES`
- `OPAY_CREATE_URL`
- `OPAY_STATUS_URL`
- `OPAY_RETURN_URL`
- `SITE_URL`

Callback URL:

`https://YOUR-DOMAIN/api/opay/callback`

Configure that same callback URL in your OPay merchant dashboard when required.

The OPay callback handler validates the callback signature and compares the callback amount/currency with the server-stored order before marking the order as paid.

### Email broadcasts

The admin email broadcast endpoint uses Resend's batch email API.

Set:

- `RESEND_API_KEY`
- `EMAIL_FROM`

Use a verified sender/domain in your email provider. The admin dashboard is restricted by the API to customers with recorded `marketing_opt_in=true`; the dashboard cannot send promotional broadcasts to customers who have not opted in.

## Railway deployment

1. Create a Railway project and choose **Deploy from GitHub repo**.
2. Select `kingzarry7-crypto/shopmore` and the `main` branch.
3. Railway will detect Node from `package.json` and run `npm start`, which starts `server.js`.
4. Add the production variables from `.env.example` in the Railway service Variables tab. Keep secrets out of GitHub.
5. Set the Railway healthcheck path to `/api/health`. Railway waits for a `2xx` response before activating the new deployment.
6. Generate a Railway public domain after the first healthy deployment.
7. Set `SITE_URL` to that public HTTPS URL and set `OPAY_RETURN_URL` to `https://YOUR-DOMAIN/#/orders`.
8. Configure the OPay callback URL as `https://YOUR-DOMAIN/api/opay/callback`.

Railway provides the `PORT` variable automatically; `server.js` listens on `0.0.0.0:$PORT`.

Never commit the service-role key, OPay private key or Resend API key.

## Private administrator access

The administrator page is not part of the public Cloudflare storefront and is not linked from customer pages. The Railway backend serves `admin.html` only at the exact `ADMIN_PATH` environment value. The predictable `/admin`, `/admin/`, and `/admin.html` paths return 404.

For owner-only access:

1. Set `ADMIN_EMAILS` in Railway to **one email address only**: the email on your owner Supabase account.
2. Set `ADMIN_PATH` in Railway to a long, randomly generated private path (at least 12 characters). Do not put the real value in GitHub or share it publicly.
3. Apply `supabase/admin-allowlist.sql` in the existing Supabase SQL Editor before deploying this version. The main `supabase/schema.sql` also includes the allowlist table for new installations.
4. The backend synchronizes only the configured email into `admin_allowlist`. Supabase Storage and admin RLS policies use that server-managed table; a stale `profiles.role='admin'` value alone does not grant access.
5. Sign in at the private path using the configured owner email. Customers cannot discover an admin link in the storefront and receive 403 from administrator APIs.

If `ADMIN_PATH` is unset, the administrator page is disabled.

## Cloudflare storefront

The public frontend is built into `dist/`; the build deliberately copies only `index.html` and `assets/`, never `admin.html`, server code, or environment files. A Cloudflare Worker serves those static assets and proxies `/api/*` plus the exact private admin path to the existing Railway backend.

1. Keep the existing Node.js API service on Railway. Set Railway `ADMIN_PATH` and `ADMIN_EMAILS` as described above.
2. Build the public site with `npm run build:cloudflare`.
3. Configure the Worker variable `API_ORIGIN` as `https://shopmore-production-a2df.up.railway.app` (the current Shop More Railway service origin). Configure the Worker secret `ADMIN_PATH` to the exact same private path as Railway. Configure the same strong `CRON_SECRET` value as a Railway service variable and a Cloudflare Worker secret (`npx wrangler secret put CRON_SECRET`).
4. Deploy with `npm run deploy:cloudflare`, then attach the desired public hostname to the Worker in Cloudflare.
5. Set Railway `SITE_URL` and `OPAY_RETURN_URL` to the public Cloudflare hostname. Keep the OPay callback routed to `https://YOUR-CLOUDFLARE-DOMAIN/api/opay/callback`.

The Worker returns 503 for API calls until `API_ORIGIN` is configured. It also runs the protected payment-expiry cleanup every five minutes; this scheduled task fails closed if the same strong `CRON_SECRET` is not set in both Railway and Cloudflare. Do not switch production traffic or DNS until the branch tests, Cloudflare build, Supabase migration, and OPay sandbox flow have all been verified.

## Run locally

This project is dependency-light. Serve the directory with any static server for the storefront pages. The production server is `server.js`; Railway runs it with the configured environment variables.

Example static server:

```bash
python3 -m http.server 4173
```

## Production checklist

- Connect a real Supabase project and run the schema.
- Configure email OTP and an SMS provider.
- Set exactly one owner email in `ADMIN_EMAILS`, configure a private `ADMIN_PATH`, and apply `supabase/admin-allowlist.sql` to existing projects.
- Put all secrets in Railway service Variables.
- Confirm OPay has enabled the intended country/currency/payment method for the merchant account and run sandbox tests before production.
- Configure the OPay callback URL.
- Verify the Resend sender/domain.
- Replace sample catalog data and product images through the private administrator page.
- Review privacy, refund, shipping, terms, tax and consumer-protection requirements before taking live orders.

## Security notes

Customer profile writes are server-managed so customers cannot change their own role. Order totals are recalculated on the server from the current product catalog. OPay payment state is only changed after the payment reference and amount are verified.

## Seller marketplace and Flutterwave subscriptions

Seller accounts use a NGN 5,000 monthly Flutterwave Payment Plan and a 5% commission on successful product sales. Customer checkout remains on the existing OPay/manual-transfer flow.

Configure these Railway variables:
- `FLW_SECRET_KEY`: Flutterwave secret key (server-side only).
- `FLW_SELLER_PLAN_ID`: ID of a Flutterwave plan configured for NGN 5,000, monthly, with no fixed duration.
- `FLW_WEBHOOK_SECRET_HASH`: the webhook secret hash configured in Flutterwave.
- `SITE_URL`: public ShopMore origin used for the Flutterwave return URL.

In Flutterwave, create the monthly plan, then configure the webhook URL as `https://YOUR-SHOPMORE-DOMAIN/api/flutterwave/webhook`. Enable `charge.completed` and `subscription.cancelled` events and webhook retries. Payment Plans are card-only. The webhook verifies the transaction against Flutterwave before activating or extending a seller subscription.

Apply the migration `supabase/migrations/20261105014500_seller_marketplace_flutterwave.sql` to the target Supabase project before enabling the seller endpoints. Do not expose Flutterwave or Supabase service secrets in browser code.

Seller Centre: `/seller.html` (or `/seller` on the Railway API origin). Sellers can apply, pay the subscription, add products, and view only their own product order items and earnings. Commission records are an accounting ledger; they do not automatically transfer seller funds. Seller payouts remain pending until ShopMore pays them through its payout process.
