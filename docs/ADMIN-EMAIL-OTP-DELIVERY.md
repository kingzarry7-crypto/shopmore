# ShopMore owner admin OTP delivery

The owner console no longer sends clickable Supabase magic links. Supabase Auth logs showed repeated `One-time token not found` failures on the private owner-console callback. This is consistent with email security scanners consuming single-use links before the owner opens them.

The owner sign-in code is now delivered through the ShopMore server:

1. The browser posts the owner email to `/api/admin/auth/send-code`.
2. The server checks both the configured `ADMIN_EMAILS` allowlist and a pre-existing `admin_allowlist` database record. Unknown addresses receive the same generic success response and no email.
3. The server uses the Supabase service-role key to generate a magic-link OTP, but never sends or returns the generated link.
4. The server sends only the numeric OTP through the existing Resend integration using `RESEND_API_KEY` and `EMAIL_FROM`.
5. The browser verifies the code with `supabase.auth.verifyOtp({ email, token, type: 'magiclink' })`.
6. The existing `/api/me` owner authorization check still gates dashboard access.

No Supabase email-template change, custom SMTP setup, database migration, or service-role key exposure in the browser is required.

The endpoint applies a shared, database-backed 60-second per-email cooldown and 10-per-hour per-IP limit. Requests are serialized with transaction-scoped advisory locks, so limits are consistent across server instances and concurrent requests. Email and IP identifiers are HMAC-SHA-256 digests derived with the server-only Supabase service-role key; raw identifiers are not stored. The database function and table are inaccessible to browser roles, with execution granted only to `service_role`. If the limiter is unavailable or returns an unexpected result, the endpoint fails closed with a temporary-unavailable response. The endpoint also fails closed if the Supabase allowlist lookup, OTP generation, or Resend delivery fails.
