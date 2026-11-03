const { json, supa } = require('./_supabase');
const { normalizeStoreSettings } = require('./_store-settings');

module.exports = async function (req, res) {
  if (req.method !== 'GET') return json(res, 405, { error: 'Method not allowed' });
  try {
    const response = await supa('/rest/v1/store_settings?id=eq.1&select=*', {}, true);
    if (!response.ok) throw new Error('Store settings are unavailable');
    const rows = await response.json();
    return json(res, 200, { settings: normalizeStoreSettings(rows[0]) });
  } catch (error) {
    return json(res, 503, { error: 'Store settings are temporarily unavailable' });
  }
};
