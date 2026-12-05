# ShopMore password reset by email code

ShopMore uses Supabase Auth's password-recovery OTP flow. The customer enters their account email, receives a one-time code, enters that code in ShopMore, and chooses a new password. The website verifies the code with `verifyOtp({ type: "recovery" })` before calling `updateUser({ password })`.

## Required Supabase email-template setting

The Reset Password template controls whether Supabase emails a link or a code. To send a code:

1. Open the Supabase project used by ShopMore.
2. Go to **Authentication → Email Templates → Reset Password**.
3. Set the subject to **Your ShopMore password reset code**.
4. Replace any `{{ .ConfirmationURL }}` link with the `{{ .Token }}` variable. Supabase documents `{{ .Token }}` as the one-time code.
5. Save the template.

Suggested HTML template:

```html
<h2>Reset your ShopMore password</h2>
<p>We received a request to reset the password for your ShopMore account.</p>
<p>Enter this one-time code in the Forgot Password screen:</p>
<p style="font-size:30px;font-weight:700;letter-spacing:8px">{{ .Token }}</p>
<p>This code expires according to the OTP expiry configured in Supabase and can only be used once.</p>
<p>If you did not request a password reset, you can ignore this email. Your password will not change unless the code is verified.</p>
```

The Supabase `{{ .Token }}` value uses the project's configured email OTP length. ShopMore's recovery field accepts 6–8 digits so it remains compatible with the project's setting (including the existing eight-digit signup configuration). Do not change the project-wide OTP length just for password recovery.

## Expected customer flow

1. Customer selects **Forgot password?** and enters their account email.
2. ShopMore calls `resetPasswordForEmail(email)`.
3. Supabase sends the Reset Password email template containing the code.
4. Customer enters the code (6–8 digits, matching the Supabase project setting) and a new password (twice).
5. ShopMore verifies the code with `type: "recovery"`, then updates the password.
6. The customer returns to login.

Do not send test messages to real customer addresses during deployment checks. Verify the flow with a controlled test account.
