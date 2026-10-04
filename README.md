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

Use a verified sender/domain in your email provider. The admin dashboard defaults to marketing-opt-in subscribers; use an all-customer audience only when you have a lawful basis to email those recipients.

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

## Run locally

This project is dependency-light. Serve the directory with any static server for the storefront pages. The production server is `server.js`; Railway runs it with the configured environment variables.

Example static server:

```bash
python3 -m http.server 4173
```

## Production checklist

- Connect a real Supabase project and run the schema.
- Configure email OTP and an SMS provider.
- Create the first admin and set its email in `ADMIN_EMAILS`.
- Put all secrets in Railway service Variables.
- Confirm OPay has enabled the intended country/currency/payment method for the merchant account and run sandbox tests before production.
- Configure the OPay callback URL.
- Verify the Resend sender/domain.
- Replace sample catalog data and product images through the admin dashboard.
- Review privacy, refund, shipping, terms, tax and consumer-protection requirements before taking live orders.

## Security notes

Customer profile writes are server-managed so customers cannot change their own role. Order totals are recalculated on the server from the current product catalog. OPay payment state is only changed after the payment reference and amount are verified.
