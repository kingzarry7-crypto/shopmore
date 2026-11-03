const { json } = require('../_supabase');
const { cleanupExpiredOrders } = require('../_cleanup');

module.exports = async function (req, res) {
  const secret = String(process.env.CRON_SECRET || '');
  if (!secret) return json(res, 503, { error: 'Scheduled cleanup is not configured' });
  if (String(req.headers && req.headers.authorization || '') !== 'Bearer ' + secret) {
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
