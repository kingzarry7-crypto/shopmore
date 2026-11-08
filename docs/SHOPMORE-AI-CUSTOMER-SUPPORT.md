# SHOPMORE Customer Support

The storefront support widget is served from `support-chat.js` and `support-chat.css`. Its API requests are proxied by the Cloudflare Worker to the existing Railway backend.

## Database

Apply `supabase/migrations/202611090001_shopmore_ai_customer_support.sql` to the ShopMore Supabase project before enabling the feature. The migration creates private support conversations, message history, FAQs, assistant settings and a private `support-attachments` storage bucket. Support tables have RLS enabled and direct `anon` / `authenticated` access revoked; the backend uses the service role only after checking conversation ownership or the server-side admin allowlist.

## Railway environment

Set these on the ShopMore production backend service:

- `OPENAI_API_KEY` — required for generative AI replies.
- `OPENAI_MODEL` — optional; defaults to `gpt-4o-mini`.
- `OPENAI_BASE_URL` — optional; defaults to `https://api.openai.com/v1` and supports compatible chat-completions providers.

The AI key stays on Railway and is never sent to the browser. If the key is absent or the provider is temporarily unavailable, the assistant uses safe deterministic responses based on current products, FAQs and verified order context, and customers can still request human support.

## Admin setup

Open the private ShopMore admin dashboard and select **Customer support**. Configure the WhatsApp number in international format (for example, `+234...`), support email, business hours, delivery and returns policies, payment methods, welcome message, FAQs and AI instructions. The assistant's order/payment safety rules remain enforced independently of the custom instructions.

## Customer order privacy

- Signed-in customers can retrieve order facts only for rows whose `user_id` matches their authenticated Supabase user.
- Guest customers must provide a valid ShopMore tracking code and the checkout phone number; the backend compares normalized phone numbers before exposing limited order facts.
- An order number by itself never grants access to order information.
- Refunds, cancellations and payment approvals are never automatically confirmed by the assistant; unresolved requests are escalated to the admin inbox.

## Attachments

Customers can upload JPG, PNG or WEBP images up to 3 MB. Uploads are stored in the private support bucket and served through short-lived signed URLs. The API verifies conversation ownership, validates image signatures and rate-limits uploads.
