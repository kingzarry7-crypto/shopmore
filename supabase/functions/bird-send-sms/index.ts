import { Webhook } from "https://esm.sh/standardwebhooks@1.0.0";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const hookSecret = Deno.env.get("SEND_SMS_HOOK_SECRET");
  const birdApiKey = Deno.env.get("BIRD_API_KEY");
  const birdApiBaseUrl = (Deno.env.get("BIRD_API_BASE_URL") || "https://eu1.platform.bird.com").replace(/\/$/, "");
  const originator = Deno.env.get("BIRD_SMS_ORIGINATOR") || "SHOPMORE";

  if (!hookSecret || !birdApiKey) {
    console.error("Bird SMS hook is missing required server secrets.");
    return json({ error: "SMS provider is not configured" }, 500);
  }

  try {
    // Supabase signs HTTP Auth Hook requests using Standard Webhooks.
    // Verify the raw body before reading or trusting the OTP.
    const rawBody = await req.text();
    const secret = hookSecret.replace(/^v1,whsec_/, "");
    const webhook = new Webhook(secret);
    const event = webhook.verify(rawBody, Object.fromEntries(req.headers)) as {
      user?: { phone?: string };
      sms?: { otp?: string };
    };

    const phone = event.user?.phone;
    const otp = event.sms?.otp;

    if (!phone || !/^\+[1-9]\d{7,14}$/.test(phone) || !otp || !/^\d{4,10}$/.test(otp)) {
      console.error("Supabase SMS hook payload did not contain a valid phone number and OTP.");
      return json({ error: "Invalid SMS event" }, 400);
    }

    const message = `Your ShopMore verification code is ${otp}. Do not share this code with anyone.`;
    const webhookId = req.headers.get("webhook-id");

    const birdResponse = await fetch(`${birdApiBaseUrl}/v1/sms/messages`, {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${birdApiKey}`,
        "Content-Type": "application/json",
        ...(webhookId ? { "Idempotency-Key": webhookId } : {}),
      },
      body: JSON.stringify({
        to: phone,
        from: originator,
        text: message,
        category: "authentication",
      }),
    });

    if (!birdResponse.ok) {
      // Do not log the request body, phone number, or OTP.
      console.error("Bird SMS send failed with HTTP status:", birdResponse.status);
      return json({ error: "SMS delivery provider rejected the request" }, 502);
    }

    // Supabase treats a 2xx response as successful hook delivery.
    return new Response(null, { status: 200 });
  } catch (error) {
    console.error("Bird SMS hook request failed:", error instanceof Error ? error.message : "Unknown error");
    return json({ error: "SMS hook verification or delivery failed" }, 500);
  }
});
