'use strict';

const { json, requireAdmin } = require('../../_supabase');
const { getCjClient } = require('./_client');

module.exports = async function(req, res) {
  const admin = await requireAdmin(req, res);
  if (!admin) return;
  if (req.method !== 'POST') return json(res, 405, { error: 'Method not allowed' });
  if (!String(process.env.CJ_API_KEY || '').trim()) {
    return json(res, 503, { error: 'CJ_API_KEY is missing from the ShopMore Railway backend.' });
  }
  try {
    // Read-only: authenticate and search a small catalogue page only.
    // Credentials and access tokens are never returned to the browser.
    const result = await getCjClient().searchProducts({
      keyword: 'wireless headphones',
      page: 1,
      size: 5
    });
    return json(res, 200, {
      connected: true,
      authenticated: true,
      search_ok: true,
      tested_keyword: 'wireless headphones',
      total_records: Number(result.total_records) || 0,
      sample_results: Array.isArray(result.products) ? result.products.length : 0,
      no_products_imported: true,
      no_order_created: true
    });
  } catch (error) {
    return json(res, 502, {
      connected: false,
      authenticated: false,
      search_ok: false,
      error: String(error && error.message || 'CJ API authentication or catalogue search failed.').slice(0, 240),
      no_products_imported: true,
      no_order_created: true
    });
  }
};
