# ShopMore customer authentication email branding

ShopMore customer signup verification still uses Supabase Auth's built-in signup OTP delivery. Its visual template is controlled by the Supabase project's **Authentication → Email Templates → Confirm signup** setting, not by storefront HTML or the Resend API.

To make the signup code email match the ShopMore-branded design, update the **Confirm signup** template in the Supabase dashboard. Keep the token placeholder exactly as `{{ .Token }}`; do not replace it with a magic link because the storefront verifies signup using `verifyOtp({ type: "signup" })`.

Use this HTML body:

```html
<div style="margin:0;padding:32px 12px;background:#f4f7f6;font-family:Arial,Helvetica,sans-serif;color:#17211f">
  <div style="max-width:560px;margin:0 auto;background:#ffffff;border-radius:18px;overflow:hidden">
    <div style="padding:28px 24px 18px;text-align:center">
      <div style="font-size:27px;font-weight:800;letter-spacing:-1px;color:#138b83">SHOP<span style="color:#c69a37">MORE</span></div>
    </div>
    <div style="padding:20px 34px 34px">
      <h1 style="margin:0 0 20px;text-align:center;font-family:Georgia,serif;font-size:30px;line-height:1.25">Your ShopMore verification code</h1>
      <p style="font-size:16px;line-height:1.7">Hello,</p>
      <p style="font-size:16px;line-height:1.7">Please verify your email address using this one-time code:</p>
      <div style="margin:28px 0;padding:20px 12px;border-radius:12px;background:#f1f5f4;text-align:center">
        <span style="font-size:38px;font-weight:800;letter-spacing:9px;color:#17211f">{{ .Token }}</span>
      </div>
      <p style="font-size:14px;line-height:1.7;color:#52615d">This code expires shortly and can only be used once. Do not share it with anyone.</p>
      <p style="font-size:14px;line-height:1.7;color:#52615d">If you did not create a ShopMore account, you can ignore this email.</p>
    </div>
    <div style="padding:18px 24px;background:#f8faf9;text-align:center;font-size:12px;color:#71807b">ShopMore · Quality products. Clear prices. Simple shopping.</div>
  </div>
</div>
```

Suggested subject: **Your ShopMore verification code**

The email should contain only the one-time code as its prominent numeric value. Gmail may then offer its own automatic **Copy code** suggestion, but Gmail controls that interface and does not guarantee it for every message or device.

The password-reset email is sent separately by the ShopMore API through Resend and contains a secure, single-use reset link. It does not expose the recovery code.
