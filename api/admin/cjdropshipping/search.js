'use strict';

const { json, requireAdmin } = require('../../_supabase');
const { createCjClient } = require('../../../lib/suppliers/cjdropshipping-client');

module.exports = async function(req, res) {
  const admin = await requireAdmin(req, res);
  if (!admin) return;
  if (req.method !== 'POST') return json(res, 405, { error: 'Method not allowed' });
  if (!process.env.CJ_API_KEY) {
    return json(res, 503, { error: 'CJdropshipping is not connected. Configure CJ_API_KEY as a backend secret after authorizing the CJ API app.' });
  }
  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
    const result = await createCjClient({ apiKey: process.env.CJ_API_KEY }).searchProducts({
      keyword: body.keyword,
      page: body.page == null ? 1 : body.page,
      size: body.size == null ? 10 : Math.min(Number(body.size), 20),
      countryCode: body.stock_country
    });
    const products = result.products.map(item => ({
      id: String(item.id || ''),
      title: String(item.nameEn || '').trim(),
      sku: String(item.sku || item.spu || ''),
      category: String(item.threeCategoryName || item.categoryName || ''),
      image_url: /^https:\/\//i.test(String(item.bigImage || '')) ? item.bigImage : '',
      description: String(item.description || '').trim(),
      source_cost_usd: Number(item.nowPrice || item.discountPrice || item.sellPrice),
      stock: Number(item.totalVerifiedInventory ?? item.warehouseInventoryNum ?? 0),
      free_shipping_flag: Number(item.addMarkStatus) === 1
    })).filter(item => item.id && item.title && Number.isFinite(item.source_cost_usd) && item.source_cost_usd > 0);
    return json(res, 200, {
      supplier: 'cjdropshipping',
      results: products,
      page: result.page,
      page_size: result.page_size,
      total_records: result.total_records,
      live_api: true,
      imported: false
    });
  } catch (error) {
    return json(res, 502, { error: error.message || 'CJdropshipping product search failed.' });
  }
};
