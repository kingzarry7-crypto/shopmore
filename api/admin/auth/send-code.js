const { json, supa, isConfiguredAdmin } = require('../../_supabase');

const emailCooldowns = new Map();
const ipWindows = new Map();

function clientIp(req) {
  const cfIp = String(req.headers['cf-connecting-ip'] || '').trim();
  if (cfIp) return cfIp;
  const forwarded = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
  return forwarded || String(req.socket?.remoteAddress || 'unknown');
}

function consumeRateLimit(email, ip) {
  const now = Date.now();
  const cooldown = emailCooldowns.get(email) || 0;
  if (now < cooldown) return false;

  const window = ipWindows.get(ip);
  if (!window || now >= window.resetAt) {
    ipWindows.set(ip, { count: 1, resetAt: now + 60 * 60 * 1000 });
  } else {
    if (window.count >= 10) return false;
    window.count += 1;
  }

  emailCooldowns.set(email, now + 60 * 1000);
  if (emailCooldowns.size > 5000) {
    for (const [key, until] of emailCooldowns) if (until <= now) emailCooldowns.delete(key);
  }
  if (ipWindows.size > 5000) {
    for (const [key, value] of ipWindows) if (value.resetAt <= now) ipWindows.delete(key);
  }
  return true;
}

module.exports = async function sendOwnerCode(req, res) {
  if (req.method !== 'POST') return json(res, 405, { error: 'Method not allowed' });

  let body = req.body || {};
  try {
    if (typeof body === 'string') body = JSON.parse(body);
  } catch {
    return json(res, 400, { error: 'Invalid request body' });
  }

  const email = String(body.email || '').trim().toLowerCase();
  if (!/^[^@\\s]+@[^@\\s]+\\.[^@\\s]+$/.test(email)) {
    return json(res, 400, { error: 'Enter a valid owner email address.' });
  }

  // Keep responses indistinguishable for non-owner addresses.
  if (!isConfiguredAdmin(email)) return json(res, 200, { ok: true });
  if (!consumeRateLimit(email, clientIp(req))) {
    return json(res, 429, { error: 'Please wait before requesting another owner sign-in code.' });
  }

  const resendKey = process.env.RESEND_API_KEY || '';
  const sender = process.env.EMAIL_FROM || '';
  if (!resendKey || !sender) {
    return json(res, 503, { error: 'Owner email delivery is not configured. Contact the store operator.' });
  }

  try {
    // Require a pre-existing owner allowlist record so generateLink cannot create a new user.
    const allowlist = await supa('/rest/v1/admin_allowlist?select=user_id&email=eq.' + encodeURIComponent(email) + '&limit=1', {}, true);
    if (!allowlist.ok) throw new Error('Owner allowlist lookup failed');
    const allowedRows = await allowlist.json();
    if (!Array.isArray(allowedRows) || allowedRows.length !== 1) return json(res, 200, { ok: true });

    // Generate the one-time Supabase magic-link OTP server-side, but never send the link.
    const generated = await supa('/auth/v1/admin/generate_link', {
      method: 'POST',
      body: JSON.stringify({ type: 'magiclink', email })
    }, true);
    const generatedBody = await generated.json().catch(() => ({}));
    if (!generated.ok) throw new Error('Supabase could not generate the owner OTP');
    const otp = String(generatedBody.properties?.email_otp || generatedBody.email_otp || '');
    if (!/^\\d{8}$/.test(otp)) throw new Error('Supabase returned an unexpected owner OTP format');

    const html = '<div style="font-family:Arial,sans-serif;max-width:560px;margin:auto;color:#111827">' +
      '<h2>Shop More owner sign-in code</h2>' +
      '<p>Enter this one-time code in the Shop More owner console:</p>' +
      '<p style="font-size:30px;font-weight:800;letter-spacing:7px">' + otp + '</p>' +
      '<p>This code expires and can only be used once. Do not share it with anyone.</p>' +
      '<p>If you did not request this code, you can ignore this email.</p></div>';
    const sent = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer ' + resendKey,
        'Content-Type': 'application/json',
        'Idempotency-Key': 'shopmore-owner-otp-' + Date.now() + '-' + Math.random().toString(36).slice(2)
      },
      body: JSON.stringify({
        from: sender,
        to: [email],
        subject: 'Shop More owner sign-in code',
        html,
        text: 'Your Shop More owner sign-in code is ' + otp + '. It expires and can only be used once. Do not share it.'
      })
    });
    if (!sent.ok) throw new Error('Resend could not deliver the owner OTP');
    return json(res, 200, { ok: true });
  } catch (error) {
    console.error('Shop More owner OTP delivery failed:', error.message || 'unknown error');
    return json(res, 502, { error: 'Could not send the owner sign-in code. Please wait and try again.' });
  }
};
