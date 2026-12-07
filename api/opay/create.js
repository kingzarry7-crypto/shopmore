const { json } = require('../_supabase');

module.exports = async function (req, res) {
  return json(res, 410, {
    error: 'This payment endpoint is retired. Complete customer checkout through Flutterwave only.'
  });
};
