const { json } = require('../_supabase');

module.exports = async function (req, res) {
  return json(res, 410, {
    error: 'OPay manual checkout has been removed. ShopMore accepts customer checkout payments through Flutterwave only.'
  });
};
