# Shop More — Real Store Starter

Shop More is a production-oriented ecommerce store for Nigeria. It contains the customer storefront, customer authentication, secure server-side order creation, Flutterwave-only customer checkout, an admin dashboard, product image uploads, in-app customer messaging, and email broadcasting hooks.

## Included

- Responsive storefront: home, shop, categories, search, product details, wishlist, cart and checkout.
- Customer login with email/password or phone SMS verification, plus email signup and password reset using Supabase Auth.
- Customer account page with messages, marketing preference and secure order history.
- Server-side order pricing so the browser cannot choose its own price.
- All customer checkout payments are processed through Flutterwave, with server-side transaction verification and signed webhook handling.
- Orders are marked paid only after Flutterwave independently verifies the transaction reference, amount, currency and successful status. Flutterwave displays the payment methods enabled for ShopMore and available for each transaction, which may include ATM/debit card or bank transfer.
- Expired pending payments are reconciled automatically; inventory release and order expiry are performed atomically in Supabase.
- Admin OTP login with server-side admin authorization.
- Admin dashboard for orders, product publishing/editing/hiding, product image upload, customer messages and email broadcasts.
- Supabase Storage bucket for product images.
- Resend batch email broadcast endpoint.
- Node HTTP server with Railway-compatible API routing and SPA routing. The original `/api/*.js` handlers are preserved and mounted by `server.js`.
- Local SVG fallbacks so the storefront still renders when external product images are unavailable.

## Required services

### Supabase

`supabase/schema.sql` is a legacy/base bootstrap, not a complete schema for every current ShopMore feature. It does not replace the ordered migration history in `supabase/migrations/`. Before creating a fresh production database or changing an existing one, reconcile and validate the migration history first; do not blindly run the base schema or replay migrations against a database that already has migration records. The current production migration history is under reconciliation, so use the existing configured project only with an explicitly reviewed migration plan.

Then enable:

1. Email/password authentication for customer login and signup, plus the password-reset email flow.
2. Phone/SMS authentication with an SMS provider configured in Supabase Auth for phone verification.
3. Storage access for the `product-images` bucket created by the schema.

Supabase Auth supports email/phone OTP and JWT-backed sessions. The application uses the public anon key in the browser and keeps the service-role key server-side.

After your first admin account signs in, add it to `ADMIN_EMAILS`. A configured admin email is automatically promoted to the admin role by the server so Storage admin policies also work.

### Customer payments

Configure the current Flutterwave live secret key and webhook secret hash in Railway. Customer checkout uses Flutterwave-hosted checkout; the server independently verifies every successful transaction before marking the order paid. Customers complete payment only through the secure Flutterwave hosted checkout; ShopMore confirms payment by independently verifying the transaction reference, exact amount, NGN currency and successful status. In the Flutterwave dashboard, open **Settings → Business Preferences → Payment Methods**. For the requested customer experience, enable **Card** and **Bank Transfer**, and keep **OPay** disabled (also leave any other wallet methods disabled unless ShopMore explicitly decides to offer them). ShopMore deliberately does not set a per-transaction `payment_options` override, so Flutterwave's hosted checkout follows the methods enabled in the merchant account and available for NGN.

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
6. Attach the official customer-facing domain `https://shopmore.best` to the production Cloudflare Worker.
7. Keep customer-facing `SITE_URL` set to `https://shopmore.best` and configure the Flutterwave webhook URL as `https://shopmore.best/api/flutterwave/webhook` in the Flutterwave dashboard.

Railway provides the `PORT` variable automatically; `server.js` listens on `0.0.0.0:$PORT`.

Never commit the service-role key, Flutterwave secret key or Resend API key.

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

The public frontend is built into `dist/`; the build deliberately copies `index.html`, `storefront-settings.js` and `assets/`, never `admin.html`, server code, or environment files. A Cloudflare Worker serves those static assets and proxies `/api/*` plus the exact private admin path to the existing Railway backend.

1. Keep the existing Node.js API service on Railway. Set Railway `ADMIN_PATH` and `ADMIN_EMAILS` as described above.
2. Build the public site with `npm run build:cloudflare`.
3. Configure the Worker variable `API_ORIGIN` as `https://shopmore-production-a2df.up.railway.app` (the current Shop More Railway service origin). Configure the Worker secret `ADMIN_PATH` to the exact same private path as Railway. Configure the same strong `CRON_SECRET` value as a Railway service variable and a Cloudflare Worker secret (`npx wrangler secret put CRON_SECRET`).
4. Deploy with `npm run deploy:cloudflare`, then attach the desired public hostname to the Worker in Cloudflare.
5. Set customer-facing `SITE_URL` to `https://shopmore.best`. Configure the Flutterwave webhook URL as `https://shopmore.best/api/flutterwave/webhook` in the Flutterwave dashboard. Never use a `workers.dev` or Railway-generated hostname in customer-facing links or callbacks.

The Worker returns 503 for API calls until `API_ORIGIN` is configured. It also runs protected payment-expiry cleanup every five minutes; this scheduled task fails closed if the same strong `CRON_SECRET` is not set in both Railway and Cloudflare. The Worker also requires the same private `ADMIN_PATH` value configured on Railway. Do not switch production traffic or DNS until the branch tests, Cloudflare build, Supabase migration, and Flutterwave payment verification have all been verified.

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
- Confirm Flutterwave hosted checkout, transaction verification and signed webhook handling in sandbox before production.
- Confirm that only Flutterwave-verified customer payments can mark orders paid.
- Verify the Resend sender/domain.
- Replace sample catalog data and product images through the private administrator page.
- Publish and link the privacy policy, terms and conditions, shipping policy, and returns/refunds policy before taking live orders.

## Security notes

Customer profile writes are server-managed so customers cannot change their own role. Order totals are recalculated on the server from the current product catalog. Customer order payments are marked paid only after Flutterwave independently verifies the successful transaction.

