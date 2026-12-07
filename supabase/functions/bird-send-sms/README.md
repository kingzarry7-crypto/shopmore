# ShopMore Bird SMS Auth Hook

This Edge Function sends Supabase Auth phone OTPs through the **new Bird SMS API**. Supabase remains responsible for OTP generation, expiry, rate limits, and verification.

## Supabase Edge Function secrets

Set these under **Supabase Dashboard → Edge Functions → Secrets** (never commit them to Git):

- `SEND_SMS_HOOK_SECRET`: the full HTTP Auth Hook signing secret, e.g. `v1,whsec_<base64-secret>`.
- `BIRD_API_KEY`: your Bird API key (keep the `bk_eu1_` or `bk_us1_` prefix intact).
- `BIRD_API_BASE_URL`: use `https://eu1.platform.bird.com` for an `bk_eu1_` key or `https://us1.platform.bird.com` for an `bk_us1_` key.
- `BIRD_SMS_ORIGINATOR`: approved Bird sender ID, e.g. `SHOPMORE`.

## Enable the Supabase Auth Hook

In **Supabase Dashboard → Authentication → Hooks → Send SMS**, choose **HTTP**, enable it, and set:

- URL: `https://rsywqilmggkbnjektivp.supabase.co/functions/v1/bird-send-sms`
- Secret: the exact same full `v1,whsec_...` value used for `SEND_SMS_HOOK_SECRET`.

Deploy the Edge Function with JWT verification disabled; Supabase Auth authenticates the request using the Standard Webhooks signature. Do not disable or bypass phone OTP verification.

## Bird requirements

- Enable Nigeria in Bird **SMS → Destinations**.
- Confirm your Bird account has SMS sending enabled and sufficient balance.
- Register/approve the `SHOPMORE` originator for Nigerian routes before production use.
- Bird's SMS API uses `POST /v1/sms/messages`, Bearer API key, E.164 recipient, `from`, `text`, and `category: authentication`.

## Message

`Your ShopMore verification code is <OTP>. Do not share this code with anyone.`

The OTP is supplied by Supabase in the signed hook payload. The function does not create, store, or verify OTPs itself.

## Test

After setting the secrets and enabling the hook, test a phone signup/login and phone-number change with a controlled Nigerian number. Confirm the Bird message is delivered, then enter the code in ShopMore and confirm Supabase verifies it. Test MTN, Airtel, Glo, and 9mobile separately; route availability and sender approval can differ by carrier.
