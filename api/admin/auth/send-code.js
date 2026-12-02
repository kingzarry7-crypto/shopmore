const crypto = require('node:crypto');
const { json, supa, SERVICE_KEY, isConfiguredAdmin } = require('../../_supabase');

function clientIp(req) {
  const cfIp = String(req.headers['cf-connecting-ip'] || '').trim();
  if (cfIp) return cfIp;
  // X-Forwarded-For is client-spoofable unless a trusted proxy overwrites it.
  // Use the socket peer when the Cloudflare edge header is absent.
  return String(req.socket?.remoteAddress || 'unknown');
}

async function consumeRateLimit(email, ip) {
  // Derive opaque identifiers with a server-only key; never persist raw email or IP.
  if (!SERVICE_KEY) throw new Error('Supabase service role is unavailable for OTP rate limiting');
  const hash = value => crypto.createHmac('sha256', SERVICE_KEY).update(value).digest('hex');
  const response = await supa('/rest/v1/rpc/consume_owner_otp_rate_limit', {
    method: 'POST',
    body: JSON.stringify({
      p_email_hash: hash(email),
      p_ip_hash: hash(ip)
    })
  }, true);
  if (!response.ok) throw new Error('Owner OTP rate-limit check failed');
  const allowed = await response.json();
  if (allowed !== true && allowed !== false) throw new Error('Owner OTP rate-limit returned an invalid response');
  return allowed;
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
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
    return json(res, 400, { error: 'Enter a valid owner email address.' });
  }

  // Keep responses indistinguishable for non-owner addresses.
  if (!isConfiguredAdmin(email)) return json(res, 200, { ok: true });
  try {
    if (!(await consumeRateLimit(email, clientIp(req)))) {
      return json(res, 429, { error: 'Please wait before requesting another owner sign-in code.' });
    }
  } catch (error) {
    console.error('Shop More owner OTP rate-limit check failed:', error.message || 'unknown error');
    return json(res, 503, { error: 'Owner sign-in is temporarily unavailable. Please try again shortly.' });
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
    if (!/^\d{8}$/.test(otp)) throw new Error('Supabase returned an unexpected owner OTP format');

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
