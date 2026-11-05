const { timingSafeEqual, randomUUID } = require('node:crypto');
const { json } = require('../../_supabase');

const emailCooldowns = new Map();
const ipWindows = new Map();

function safeEqual(actual, expected) {
  const left = Buffer.from(String(actual || ''));
  const right = Buffer.from(String(expected || ''));
  return left.length === right.length && left.length >= 32 && timingSafeEqual(left, right);
}

function clientIp(req) {
  const cfIp = String(req.headers['cf-connecting-ip'] || '').trim();
  if (cfIp) return cfIp;
  return String(req.socket?.remoteAddress || 'unknown');
}

function consumeRateLimit(email, ip) {
  const now = Date.now();
  if (now < (emailCooldowns.get(email) || 0)) return false;
  let window = ipWindows.get(ip);
  if (!window || now >= window.resetAt) {
    window = { count: 0, resetAt: now + 60 * 60 * 1000 };
  }
  if (window.count >= 10) return false;
  window.count += 1;
  ipWindows.set(ip, window);
  emailCooldowns.set(email, now + 60 * 1000);
  for (const [key, until] of emailCooldowns) if (until <= now) emailCooldowns.delete(key);
  for (const [key, value] of ipWindows) if (value.resetAt <= now) ipWindows.delete(key);
  return true;
}

module.exports = async function sendAverentiaOtp(req, res) {
  if (req.method !== 'POST') return json(res, 405, { error: 'Method not allowed' });

  const configuredToken = process.env.AVERENTIA_OTP_RELAY_TOKEN || '';
  const suppliedToken = String(req.headers.authorization || '').replace(/^Bearer\\s+/i, '');
  if (!configuredToken || !safeEqual(suppliedToken, configuredToken)) {
    return json(res, 401, { error: 'Unauthorized' });
  }

  let body = req.body || {};
  if (typeof body === 'string') {
    try { body = JSON.parse(body); }
    catch { return json(res, 400, { error: 'Invalid request body' }); }
  }

  const email = String(body.email || '').trim().toLowerCase();
  const code = String(body.code || '').trim();
  const intent = String(body.intent || '');
  if (!/^[^@\\s]+@[^@\\s]+\\.[^@\\s]+$/.test(email) || !/^\\d{6}$/.test(code) ||
      !['register', 'login', 'admin'].includes(intent)) {
    return json(res, 400, { error: 'Invalid OTP delivery request' });
  }
  if (!consumeRateLimit(email, clientIp(req))) {
    return json(res, 429, { error: 'Please wait before requesting another code.' });
  }

  const resendKey = process.env.RESEND_API_KEY || '';
  const sender = process.env.EMAIL_FROM || '';
  if (!resendKey || !sender) return json(res, 503, { error: 'Email delivery is not configured.' });

  const subject = intent === 'admin' ? 'AVERENTIA administrator verification code' : 'Your AVERENTIA verification code';
  const heading = intent === 'admin' ? 'Administrator verification' : 'Verify your AVERENTIA email';
  const html = '<div style="font-family:Arial,sans-serif;max-width:560px;margin:auto;color:#17251f;line-height:1.6">' +
    '<h2>' + heading + '</h2><p>Use this one-time code to continue:</p>' +
    '<p style="font-size:32px;font-weight:800;letter-spacing:8px">' + code + '</p>' +
    '<p>This code expires and can only be used once. Do not share it with anyone.</p>' +
    '<p>If you did not request this code, you can ignore this email.</p></div>';

  try {
    const sent = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer ' + resendKey,
        'Content-Type': 'application/json',
        'Idempotency-Key': 'averentia-otp-' + randomUUID()
      },
      body: JSON.stringify({
        from: sender,
        to: [email],
        subject,
        html,
        text: 'Your AVERENTIA verification code is ' + code + '. It expires and can only be used once. Do not share it.'
      })
    });
    if (!sent.ok) {
      // Do not log the recipient, code, API key, or provider response body.
      console.error('AVERENTIA OTP email delivery failed with status', sent.status);
      return json(res, 502, { error: 'Could not send the verification code. Please try again later.' });
    }
    return json(res, 200, { ok: true });
  } catch {
    console.error('AVERENTIA OTP email delivery failed before provider confirmation');
    return json(res, 502, { error: 'Could not send the verification code. Please try again later.' });
  }
};
