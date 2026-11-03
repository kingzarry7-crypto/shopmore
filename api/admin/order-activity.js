const { json, requireAdmin } = require('../_supabase');

module.exports = async function (req, res) {
  const admin = await requireAdmin(req, res);
  if (!admin) return;
  return json(res, 501, { error: 'Order activity is not implemented' });
};
