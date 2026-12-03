const { json, requireAdmin } = require('../_supabase');

const PROVIDERS = [
  { id: 'aliexpress', name: 'AliExpress', adapter_status: 'Adapter prepared', connection_status: 'Account not connected — API credentials and authorization are still required.' },
  { id: 'cjdropshipping', name: 'CJdropshipping', adapter_status: 'Adapter prepared', connection_status: 'Account not connected — API credentials and authorization are still required.' },
  { id: 'alibaba', name: 'Alibaba', adapter_status: 'Adapter prepared', connection_status: 'Account not connected — API credentials and authorization are still required.' }
];

module.exports = async function(req, res) {
  const admin = await requireAdmin(req, res);
  if (!admin) return;
  if (req.method !== 'GET') return json(res, 405, { error: 'Method not allowed' });
  // Deliberately report only integration readiness. Never return environment variables,
  // access tokens, signing keys, or other supplier credentials to the browser.
  return json(res, 200, {
    providers: PROVIDERS.map(provider => ({ ...provider, credentials_exposed: false, live_api_enabled: false })),
    review_required: true,
    automatic_publishing: false
  });
};
