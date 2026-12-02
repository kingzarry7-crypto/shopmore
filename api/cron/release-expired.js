const crypto = require('crypto');
const { json } = require('../_supabase');
function timingSafeStringEqual(a, b) {
  const left = Buffer.from(String(a), 'utf8');
  const right = Buffer.from(String(b), 'utf8');
  return left.length === right.length && crypto.timingSafeEqual(left, right);
}
const { cleanupExpiredOrders } = require('../_cleanup');

module.exports = async function (req, res) {
  const secret = String(process.env.CRON_SECRET || '');
  if (!secret) return json(res, 503, { error: 'Scheduled cleanup is not configured' });
  if (!timingSafeStringEqual(req.headers && req.headers.authorization || '', 'Bearer ' + secret)) {
    return json(res, 401, { error: 'Unauthorized' });
  }
  if (req.method !== 'GET' && req.method !== 'POST') {
    return json(res, 405, { error: 'Method not allowed' });
  }
  try {
    const result = await cleanupExpiredOrders();
    return json(res, 200, { ok: true, released: result.released, scanned: result.scanned });
  } catch (error) {
    return json(res, 500, { error: error.message || 'Cleanup failed' });
  }
};
