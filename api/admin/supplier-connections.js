const { json, requireAdmin } = require('../_supabase');

const PROVIDERS = [
  {
    id: 'jumia',
    name: 'Jumia',
    adapter_status: 'Permitted Jumia product-link capture with structured product data, product photos, specifications and variants',
    connection_status: 'Product-link capture is available. Use only catalogue content covered by your written permission.',
    setup_url: 'https://www.jumia.com.ng/',
    api_docs_url: 'https://vendorcenter.jumia.com/api-docs/',
    link_capture_enabled: true
  },
  {
    id: 'aliexpress',
    name: 'AliExpress',
    adapter_status: 'Affiliate search and dropshipper SKU/freight adapters prepared',
    connection_status: process.env.ALIEXPRESS_APP_KEY && process.env.ALIEXPRESS_APP_SECRET && process.env.ALIEXPRESS_SESSION_KEY ? 'Affiliate search and authorized dropshipper product/stock/freight APIs are configured on the backend.' : process.env.ALIEXPRESS_APP_KEY && process.env.ALIEXPRESS_APP_SECRET ? 'Affiliate catalogue search configured. Dropshipper import needs an authorized AliExpress session stored as ALIEXPRESS_SESSION_KEY.' : 'Not connected. Configure an AliExpress app key/secret and a separately authorized dropshipper session as private backend secrets.',
    setup_url: 'https://open.aliexpress.com/',
    api_docs_url: 'https://developer.alibaba.com/docs/api.htm?apiId=60452'
  },
  {
    id: 'cjdropshipping',
    name: 'CJdropshipping',
    adapter_status: 'CJ API v2 catalogue, verified real-time inventory and freight adapters prepared',
    connection_status: process.env.CJ_API_KEY ? 'CJ API key is present on the backend. Use Test CJ connection to verify live authentication and catalogue search.' : 'Not connected. Add CJ_API_KEY as a private backend secret after installing the CJ API app and creating an API key.',
    setup_url: 'https://www.cjdropshipping.com/my.html#/authorize/API',
    api_docs_url: 'https://developers.cjdropshipping.com/en/api/api2/api/product.html'
  },
  {
    id: 'alibaba',
    name: 'Alibaba.com',
    adapter_status: 'Authorized buyer supplier-history adapter prepared',
    connection_status: process.env.ALIBABA_APP_KEY && process.env.ALIBABA_APP_SECRET && process.env.ALIBABA_SESSION_KEY ? 'Alibaba buyer history API configured. This lists prior order suppliers and their previously ordered products only; no current stock/freight import.' : 'Not connected. Configure ALIBABA_APP_KEY, ALIBABA_APP_SECRET and the authorized buyer ALIBABA_SESSION_KEY as private backend secrets.',
    setup_url: 'https://developer.alibaba.com/',
    api_docs_url: 'https://developer.alibaba.com/docs/doc.htm?articleId=118416&docType=1&treeId=684'
  }
];

module.exports = async function(req, res) {
  const admin = await requireAdmin(req, res);
  if (!admin) return;
  if (req.method !== 'GET') return json(res, 405, { error: 'Method not allowed' });
  // Deliberately report only integration readiness. Never return environment variables,
  // access tokens, signing keys, or other supplier credentials to the browser.
  return json(res, 200, {
    providers: PROVIDERS.map(provider => {
      const cjEnabled = provider.id === 'cjdropshipping' && Boolean(process.env.CJ_API_KEY);
      const aliExpressSearchEnabled = provider.id === 'aliexpress' &&
        Boolean(process.env.ALIEXPRESS_APP_KEY && process.env.ALIEXPRESS_APP_SECRET);
      const aliExpressImportEnabled = aliExpressSearchEnabled && Boolean(process.env.ALIEXPRESS_SESSION_KEY);
      const alibabaBuyerEnabled = provider.id === 'alibaba' && Boolean(process.env.ALIBABA_APP_KEY && process.env.ALIBABA_APP_SECRET && process.env.ALIBABA_SESSION_KEY);
      return {
        ...provider,
        credentials_exposed: false,
        live_api_enabled: cjEnabled || aliExpressSearchEnabled || aliExpressImportEnabled || alibabaBuyerEnabled,
        catalogue_search_enabled: cjEnabled || aliExpressSearchEnabled || provider.id === 'jumia',
        import_enabled: cjEnabled || aliExpressImportEnabled || provider.id === 'jumia',
        supplier_history_enabled: alibabaBuyerEnabled
      };
    }),
    review_required: true,
    automatic_publishing: false
  });
};
