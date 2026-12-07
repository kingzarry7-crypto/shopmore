const { json } = require('../_supabase');

module.exports = async function (req, res) {
  return json(res, 410, {
    error: 'Manual transfer rejection is no longer part of checkout. Customer payments are handled by Flutterwave.'
  });
};
