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
  // Trust Cloudflare's edge-populated client IP header, otherwise use the
  // socket peer. Do not trust client-supplied X-Forwarded-For/X-Real-IP values.
  const raw = req.headers?.['cf-connecting-ip'] || req.socket?.remoteAddress || 'unknown';
  return String(raw).trim().slice(0, 128) || 'unknown';
}

module.exports = { consumeAiRateLimit, requestIp };
