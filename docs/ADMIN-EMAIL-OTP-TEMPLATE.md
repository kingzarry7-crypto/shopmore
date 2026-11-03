# ShopMore owner admin email OTP template

The owner console uses Supabase email OTP sign-in. A clickable magic link can be opened by mail security scanners, which consumes the one-time token before the owner clicks it. The Supabase Auth logs showed repeated `One-time token not found` responses on the owner-console callback.

In the hosted Supabase project:

1. Open **Authentication → Email Templates → Magic Link**.
2. Replace the clickable-link template with the code template below.
3. Save the template.

Use the exact `{{ .Token }}` variable. Do not include `{{ .ConfirmationURL }}` in this Magic Link template, because Supabase sends a clickable magic link when that variable is present.

```html
<h2>Shop More owner sign-in code</h2>
<p>Use this one-time code to sign in to the Shop More owner console:</p>
<p style="font-size:28px;font-weight:700;letter-spacing:6px">{{ .Token }}</p>
<p>This code is for the owner account only. Do not share it with anyone.</p>
<p>If you did not request this code, you can ignore this email.</p>
```

The owner console accepts the project's configured email OTP length (currently eight digits in the ShopMore customer signup and recovery flows). Keep the existing owner email allowlist and server-side `/api/me` authorization unchanged.

The customer signup confirmation and password recovery templates are separate templates; do not change them as part of this owner-login fix.
