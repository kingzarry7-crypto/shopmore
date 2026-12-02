const { json } = require('./_supabase');
module.exports = async function handler(req, res) {
  if (req.method !== 'GET') return json(res, 405, { error: 'Method not allowed' });
  // Keep public health checks useful without advertising configured integrations.
  return json(res, 200, { ok: true });
};
