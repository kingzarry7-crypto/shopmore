'use strict';

const crypto = require('crypto');
const { json, requireUser, supa } = require('./_supabase');

function deviceLabel(userAgent) {
  const ua = String(userAgent || '');
  const androidModel = /Android[^;)]*;\\s*([^;)]+)/i.exec(ua);
  const os = /iPhone/i.test(ua) ? 'iPhone' :
    /iPad/i.test(ua) ? 'iPad' :
    /iPod/i.test(ua) ? 'iPod' :
    /Android/i.test(ua) ? 'Android device' + (androidModel && androidModel[1] ? ' (' + androidModel[1].trim().slice(0, 60) + ')' : '') :
    /Windows/i.test(ua) ? 'Windows device' :
    /Macintosh|Mac OS/i.test(ua) ? 'Mac device' :
    /Linux/i.test(ua) ? 'Linux device' : 'Unknown device';
  const browser = /Edg\//i.test(ua) ? 'Microsoft Edge' :
    /Firefox\//i.test(ua) ? 'Firefox' :
    /CriOS\//i.test(ua) ? 'Chrome on iOS' :
    /Chrome\//i.test(ua) ? 'Chrome' :
    /Safari\//i.test(ua) && !/Chrome|Chromium/i.test(ua) ? 'Safari' :
    'Unknown browser';
  return os + ' · ' + browser;
}

function locationLabel(req) {
  const city = String(req.headers['cf-ipcity'] || '').trim();
  const countryCode = String(req.headers['cf-ipcountry'] || '').trim().toUpperCase();
  const countries = { NG: 'Nigeria', GB: 'United Kingdom', US: 'United States', CA: 'Canada', GH: 'Ghana', ZA: 'South Africa', KE: 'Kenya', DE: 'Germany', FR: 'France', IN: 'India' };
  const country = countries[countryCode] || (countryCode && countryCode !== 'XX' ? countryCode : '');
  return [city, country].filter(Boolean).join(', ') || 'Location unavailable (network location not supplied)';
}

function escapeHtml(value) {
  return String(value == null ? '' : value).replace(/[&<>"']/g, ch => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[ch]);
}

module.exports = async function(req, res) {
  const session = await requireUser(req, res);
  if (!session) return;
  if (req.method !== 'POST') return json(res, 405, { error: 'Method not allowed' });

  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
    const deviceId = String(body.deviceId || '').trim();
    if (!/^[a-f0-9-]{32,64}$/i.test(deviceId)) return json(res, 400, { error: 'A valid device identifier is required' });

    const preferences = session.profile && session.profile.preferences && typeof session.profile.preferences === 'object'
      ? session.profile.preferences : {};
    const known = Array.isArray(preferences.knownLoginDevices) ? preferences.knownLoginDevices : [];
    const deviceHash = crypto.createHash('sha256').update(deviceId).digest('hex');
    const now = new Date().toISOString();
    const existing = known.find(item => item && item.id === deviceHash);
    const nextKnown = existing
      ? known.map(item => item && item.id === deviceHash ? { ...item, lastSeenAt: now } : item).slice(-10)
      : known.concat([{ id: deviceHash, lastSeenAt: now, emailSent: false }]).slice(-10);

    const saved = await supa('/rest/v1/profiles?id=eq.' + encodeURIComponent(session.user.id), {
      method: 'PATCH',
      headers: { Prefer: 'return=minimal' },
      body: JSON.stringify({ preferences: { ...preferences, knownLoginDevices: nextKnown } })
    }, true);
    if (!saved.ok) throw new Error('Could not record this login device');

    if (existing && existing.emailSent !== false) return json(res, 200, { ok: true, newDevice: false, emailSent: false });

    const to = String(session.user.email || '').trim();
    const apiKey = String(process.env.RESEND_API_KEY || '').trim();
    const from = String(process.env.EMAIL_FROM || '').trim();
    if (!to || !apiKey || !from) {
      console.warn('ShopMore new-login email not sent: recipient or Resend configuration is missing');
      return json(res, 200, { ok: true, newDevice: !existing, emailSent: false, reason: 'email_not_configured' });
    }

    const userAgent = String(req.headers['user-agent'] || 'Unknown device').slice(0, 400);
    const device = deviceLabel(userAgent);
    const location = locationLabel(req);
    const time = new Intl.DateTimeFormat('en-NG', {
      dateStyle: 'full', timeStyle: 'long', timeZone: 'Africa/Lagos'
    }).format(new Date(now)) + ' (West Africa Time)';
    const site = String(process.env.SITE_URL || 'https://shopmore.best').replace(/\/$/, '');
    const html = '<div style="margin:0;background:#f5f7f6;padding:28px 12px;font-family:Arial,sans-serif;color:#17211d"><div style="max-width:620px;margin:auto;background:#fff;border:1px solid #e6ebe8;border-radius:16px;overflow:hidden"><div style="padding:22px 26px;background:#073b36;color:#fff"><div style="font-size:25px;font-weight:800">Shop<span style="color:#e5c56b">More</span></div><div style="font-size:11px;letter-spacing:2px;color:#d5e5df;margin-top:5px">ACCOUNT SECURITY</div></div><div style="padding:28px 26px"><h1 style="font-size:22px;margin:0 0 12px">New login to your ShopMore account</h1><p style="font-size:15px;line-height:1.7;color:#475467">Hello ' + escapeHtml(session.user.email.split('@')[0]) + ', we noticed a login to your ShopMore account from a device or browser we have not seen before.</p><table role="presentation" style="width:100%;border-collapse:collapse;margin:20px 0"><tr><td style="padding:10px 0;color:#667085;border-bottom:1px solid #edf0f2">Approximate location</td><td style="padding:10px 0;text-align:right;font-weight:700;border-bottom:1px solid #edf0f2">' + escapeHtml(location) + '</td></tr><tr><td style="padding:10px 0;color:#667085;border-bottom:1px solid #edf0f2">Device and browser</td><td style="padding:10px 0;text-align:right;font-weight:700;border-bottom:1px solid #edf0f2">' + escapeHtml(device) + '</td></tr><tr><td style="padding:10px 0;color:#667085">Date and time</td><td style="padding:10px 0;text-align:right;font-weight:700">' + escapeHtml(time) + '</td></tr></table><p style="font-size:14px;line-height:1.7">If this was you, no action is needed. If you do not recognize this activity, change your ShopMore password immediately and review your account sessions.</p><p style="margin:25px 0"><a href="' + escapeHtml(site + '/#/account') + '" style="display:inline-block;padding:13px 20px;background:#e8c96e;color:#17211d;text-decoration:none;border-radius:8px;font-weight:700">Review my account security</a></p><p style="font-size:12px;color:#667085">Location is estimated from network information and may be inaccurate, especially when using a VPN or mobile network. ShopMore will never ask you to share your password or verification code by email.</p></div><div style="padding:16px 26px;background:#f8faf9;color:#98a2b3;font-size:11px">ShopMore · Nigeria · Automatic account security alert</div></div></div>';

    const sent = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + apiKey, 'Content-Type': 'application/json', 'Idempotency-Key': 'shopmore-login-' + session.user.id + '-' + deviceHash },
      body: JSON.stringify({ from, to: [to], subject: 'Security alert: new login to your ShopMore account', html })
    });
    if (!sent.ok) {
      console.warn('ShopMore new-login email was not accepted:', sent.status, (await sent.text()).slice(0, 200));
      return json(res, 200, { ok: true, newDevice: !existing, emailSent: false, reason: 'email_provider_rejected' });
    }
    const marked = nextKnown.map(item => item && item.id === deviceHash ? { ...item, emailSent: true } : item);
    const confirmation = await supa('/rest/v1/profiles?id=eq.' + encodeURIComponent(session.user.id), {
      method: 'PATCH', headers: { Prefer: 'return=minimal' },
      body: JSON.stringify({ preferences: { ...preferences, knownLoginDevices: marked } })
    }, true);
    if (!confirmation.ok) console.warn('ShopMore login alert sent but device email state could not be confirmed');
    return json(res, 200, { ok: true, newDevice: !existing, emailSent: true });
  } catch (error) {
    console.warn('ShopMore login security alert failed:', error.message);
    return json(res, 200, { ok: true, emailSent: false, reason: 'notification_unavailable' });
  }
};
