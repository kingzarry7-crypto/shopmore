const crypto = require('node:crypto');
const { json, supa, SERVICE_KEY, SUPABASE_URL } = require('../_supabase');
const { requestIp } = require('../_ai-rate-limit');

async function consumeRateLimit(email, ip) {
  if (!SERVICE_KEY) throw new Error('Auth email rate limiter is unavailable');
  const digest = value => crypto.createHmac('sha256', SERVICE_KEY).update(value).digest('hex');
  const response = await supa('/rest/v1/rpc/consume_shopmore_password_reset_limit', {
    method: 'POST',
    body: JSON.stringify({ p_email_hash: digest(email), p_ip_hash: digest(ip) })
  }, true);
  if (!response.ok) throw new Error('Auth email rate limiter is unavailable');
  const allowed = await response.json();
  if (typeof allowed !== 'boolean') throw new Error('Auth email rate limiter returned an invalid response');
  return allowed;
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, character => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[character]));
}

module.exports = async function passwordResetLink(req, res) {
  if (req.method !== 'POST') return json(res, 405, { error: 'Method not allowed' });
  let body = req.body || {};
  try { if (typeof body === 'string') body = JSON.parse(body); }
  catch { return json(res, 400, { error: 'Invalid request body' }); }
  const email = String(body.email || '').trim().toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
    return json(res, 400, { error: 'Enter a valid email address.' });
  }
  const generic = { ok: true, message: 'If an account exists for that email, a password reset link has been sent.' };
  let ip;
  try {
    ip = requestIp(req);
    if (!(await consumeRateLimit(email, ip))) {
      return json(res, 429, { error: 'Please wait before requesting another password reset link.' });
    }
  } catch (error) {
    console.error('ShopMore password reset rate-limit check failed:', error.message || 'unknown error');
    return json(res, 503, { error: 'Password reset is temporarily unavailable. Please try again shortly.' });
  }

  const resendKey = process.env.RESEND_API_KEY || '';
  const sender = process.env.EMAIL_FROM || '';
  const siteUrl = String(process.env.SITE_URL || 'https://shopmore.best').replace(/\/$/, '');
  if (!resendKey || !sender || !SUPABASE_URL) {
    return json(res, 503, { error: 'Password reset email delivery is temporarily unavailable.' });
  }

  try {
    const generated = await supa('/auth/v1/admin/generate_link', {
      method: 'POST',
      body: JSON.stringify({
        type: 'recovery',
        email,
        options: { redirectTo: siteUrl + '/' }
      })
    }, true);
    const generatedBody = await generated.json().catch(() => ({}));
    // Do not reveal whether the address belongs to a ShopMore account.
    if (!generated.ok) {
      if ([400, 404].includes(generated.status)) return json(res, 200, generic);
      throw new Error('Supabase could not generate a password recovery link');
    }
    const actionLink = String(generatedBody.properties?.action_link || generatedBody.action_link || '');
    let parsedLink;
    try { parsedLink = new URL(actionLink); } catch { throw new Error('Supabase returned an invalid recovery link'); }
    const trustedHost = new URL(SUPABASE_URL).hostname;
    if (parsedLink.protocol !== 'https:' || parsedLink.hostname !== trustedHost) {
      throw new Error('Supabase returned an untrusted recovery link');
    }

    const safeLink = escapeHtml(actionLink);
    const html = '<!doctype html><html><body style="margin:0;padding:0;background:#f4f7f6;font-family:Arial,Helvetica,sans-serif;color:#17211f">' +
      '<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#f4f7f6;padding:32px 12px"><tr><td align="center">' +
      '<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;background:#ffffff;border-radius:18px;overflow:hidden">' +
      '<tr><td align="center" style="padding:28px 24px 18px"><div style="font-size:27px;font-weight:800;letter-spacing:-1px;color:#138b83">SHOP<span style="color:#c69a37">MORE</span></div></td></tr>' +
      '<tr><td style="padding:20px 34px 34px"><h1 style="margin:0 0 20px;text-align:center;font-family:Georgia,serif;font-size:30px;line-height:1.25;color:#17211f">Reset your ShopMore password</h1>' +
      '<p style="font-size:16px;line-height:1.7">Hello,</p><p style="font-size:16px;line-height:1.7">We received a request to reset the password for your ShopMore account. Use the secure button below to choose a new password.</p>' +
      '<p style="text-align:center;margin:30px 0"><a href="' + safeLink + '" style="display:inline-block;padding:15px 28px;border-radius:999px;background:#138b83;color:#ffffff;text-decoration:none;font-weight:700;font-size:16px">Reset my password</a></p>' +
      '<p style="font-size:14px;line-height:1.7;color:#52615d">This link is single-use and expires shortly. If you did not request a password reset, you can safely ignore this email. Your password will not change unless you open the link and set a new one.</p>' +
      '<p style="font-size:13px;line-height:1.6;color:#71807b">If the button does not work, copy and paste this address into your browser:<br><a href="' + safeLink + '" style="color:#138b83;word-break:break-all">' + safeLink + '</a></p>' +
      '</td></tr><tr><td style="padding:18px 24px;background:#f8faf9;text-align:center;font-size:12px;color:#71807b">ShopMore · Quality products. Clear prices. Simple shopping.</td></tr>' +
      '</table></td></tr></table></body></html>';
    const sent = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + resendKey, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from: sender,
        to: [email],
        subject: 'Reset your ShopMore password',
        html,
        text: 'We received a request to reset your ShopMore password. Open this secure, single-use link to choose a new password: ' + actionLink + '\n\nIf you did not request this, ignore this email.'
      })
    });
    if (!sent.ok) throw new Error('Resend could not deliver the password reset email');
    return json(res, 200, generic);
  } catch (error) {
    console.error('ShopMore password reset email delivery failed:', error.message || 'unknown error');
    return json(res, 502, { error: 'Could not send the password reset email. Please wait and try again.' });
  }
};
