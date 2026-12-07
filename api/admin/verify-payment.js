const { json } = require('../_supabase');

module.exports = async function (req, res) {
  return json(res, 410, {
    error: 'Manual transfer approval has been removed. Customer orders are approved only after Flutterwave independently verifies the payment.'
  });
};
