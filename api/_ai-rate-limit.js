const crypto = require('node:crypto');
const { supa, SERVICE_KEY } = require('./_supabase');

async function consumeAiRateLimit({ bucket, subject, limit, windowSeconds }) {
  if (!SERVICE_KEY) {
    const error = new Error('AI rate limiter is not configured');
    error.code = 'AI_RATE_LIMIT_UNAVAILABLE';
    throw error;
  }
  const subjectHash = crypto.createHmac('sha256', SERVICE_KEY)
    .update(String(subject || 'unknown'))
    .digest('hex');
  let response;
  try {
    response = await supa('/rest/v1/rpc/consume_shopmore_ai_rate_limit', {
      method: 'POST',
      body: JSON.stringify({
        p_bucket: bucket,
        p_subject_hash: subjectHash,
        p_limit: limit,
        p_window_seconds: windowSeconds
      })
    }, true);
  } catch (_) {
    const error = new Error('AI rate limiter is unavailable');
    error.code = 'AI_RATE_LIMIT_UNAVAILABLE';
    throw error;
  }
  if (!response.ok) {
    const error = new Error('AI rate limiter is unavailable');
    error.code = 'AI_RATE_LIMIT_UNAVAILABLE';
    throw error;
  }
  const allowed = await response.json();
  if (typeof allowed !== 'boolean') {
    const error = new Error('AI rate limiter returned an invalid response');
    error.code = 'AI_RATE_LIMIT_UNAVAILABLE';
    throw error;
  }
  return allowed;
}

function requestIp(req) {
  const secret = String(process.env.SHOPMORE_CLIENT_IP_SECRET || '');
  const headers = req.headers || {};
  const ip = String(headers['x-shopmore-client-ip'] || '').trim();
  const timestamp = String(headers['x-shopmore-client-ip-ts'] || '').trim();
  const signature = String(headers['x-shopmore-client-ip-signature'] || '').trim();
  const fail = () => {
    const error = new Error('A verified Cloudflare client IP assertion is required');
    error.code = 'CLIENT_IP_ASSERTION_UNAVAILABLE';
    throw error;
  };
  if (secret.length < 32 || !ip || ip.length > 128 || !timestamp || !/^\\d{10}$/.test(timestamp) || !/^[0-9a-f]{64}$/i.test(signature)) return fail();
  const seconds = Number(timestamp);
  if (!Number.isSafeInteger(seconds) || Math.abs(Math.floor(Date.now() / 1000) - seconds) > 60) return fail();
  const net = require('node:net');
  if (!net.isIP(ip)) return fail();
  const path = String(req.url || '/');
  if (!path.startsWith('/') || path.includes('\\n') || path.includes('\\r')) return fail();
  const canonical = [timestamp, ip, String(req.method || 'GET').toUpperCase(), path].join('\\n');
  const expected = crypto.createHmac('sha256', secret).update(canonical).digest();
  const supplied = Buffer.from(signature, 'hex');
  if (supplied.length !== expected.length || !crypto.timingSafeEqual(supplied, expected)) return fail();
  return ip;
}

module.exports = { consumeAiRateLimit, requestIp };
