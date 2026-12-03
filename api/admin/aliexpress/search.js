'use strict';

const { json, requireAdmin } = require('../../_supabase');
const { createAliExpressClient } = require('../../../lib/suppliers/aliexpress-client');

module.exports = async function(req, res) {
  const admin = await requireAdmin(req, res);
  if (!admin) return;
  if (req.method !== 'POST') return json(res, 405, { error: 'Method not allowed' });
  if (!process.env.ALIEXPRESS_APP_KEY || !process.env.ALIEXPRESS_APP_SECRET) {
    return json(res, 503, { error: 'AliExpress affiliate search is not connected. Configure ALIEXPRESS_APP_KEY and ALIEXPRESS_APP_SECRET as backend secrets.' });
  }
  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
    const client = createAliExpressClient({
      appKey: process.env.ALIEXPRESS_APP_KEY,
      appSecret: process.env.ALIEXPRESS_APP_SECRET,
      trackingId: process.env.ALIEXPRESS_TRACKING_ID
    });
    const result = await client.searchProducts({
      keyword: body.keyword,
      page: body.page == null ? 1 : body.page,
      pageSize: body.page_size == null ? 20 : Math.min(Number(body.page_size), 50),
      shipToCountry: body.destination_country || 'NG',
      minSalePrice: body.min_price,
      maxSalePrice: body.max_price,
      sort: body.sort || 'LAST_VOLUME_DESC'
    });
    return json(res, 200, {
      supplier: 'aliexpress',
      results: result.products,
      page: result.page,
      page_size: result.page_size,
      total_records: result.total_records,
      total_pages: result.total_pages,
      catalogue_search_only: true,
      import_enabled: Boolean(process.env.ALIEXPRESS_SESSION_KEY),
      dropshipper_authorized: Boolean(process.env.ALIEXPRESS_SESSION_KEY)
    });
  } catch (error) {
    return json(res, 502, { error: error.message || 'AliExpress search failed.' });
  }
};
