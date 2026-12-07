const { json, requireAdmin } = require('../_supabase');

module.exports = async function (req, res) {
  const admin = await requireAdmin(req, res);
  if (!admin) return;
  if (req.method !== 'POST') return json(res, 405, { error: 'Method not allowed' });
  return json(res, 410, {
    error: 'Manual transfer rejection has been retired. Customer payments are handled and confirmed by Flutterwave.'
  });
};
