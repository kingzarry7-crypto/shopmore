'use strict';

const { json, requireAdmin } = require('../../_supabase');
const { getCjClient } = require('./_client');

function exactCataloguePrice(value) {
  if (value === null || value === undefined || value === '') return null;
  if (typeof value === 'number') return Number.isFinite(value) && value > 0 ? value : null;
  const text = String(value).trim().replace(/,/g, '');
  // Preserve catalogue price ranges but never treat them as a variant's exact cost.
  if (!/^(?:(?:USD)\s*)?\$?\s*\d+(?:\.\d+)?\s*(?:USD)?$/i.test(text)) return null;
  const amount = Number(text.replace(/^(?:USD)\s*/i, '').replace(/^\$\s*/, '').replace(/\s*USD$/i, '').trim());
  return Number.isFinite(amount) && amount > 0 ? amount : null;
}

module.exports = async function(req, res) {
  const admin = await requireAdmin(req, res);
  if (!admin) return;
  if (req.method !== 'POST') return json(res, 405, { error: 'Method not allowed' });
  if (!String(process.env.CJ_API_KEY || '').trim()) {
    return json(res, 503, { error: 'CJdropshipping is not connected. Configure CJ_API_KEY as a backend secret after authorizing the CJ API app.' });
  }
  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
    const page = Number(body.page == null ? 1 : body.page);
    const size = Number(body.size == null ? 20 : body.size);
    if (!Number.isInteger(page) || page < 1 || page > 1000) return json(res, 400, { error: 'CJ catalogue page must be from 1 to 1000.' });
    if (!Number.isInteger(size) || size < 1 || size > 100) return json(res, 400, { error: 'CJ page size must be from 1 to 100.' });
    const result = await getCjClient().searchProducts({
      keyword: body.keyword,
      page,
      size,
      countryCode: body.stock_country
    });
    const products = result.products.map(item => {
      const rawPrice = item.nowPrice || item.discountPrice || item.sellPrice || '';
      return {
        id: String(item.id || ''),
        title: String(item.nameEn || '').trim(),
        sku: String(item.sku || item.spu || ''),
        category: String(item.threeCategoryName || item.categoryName || ''),
        image_url: /^https:\/\//i.test(String(item.bigImage || '')) ? item.bigImage : '',
        source_cost_usd: exactCataloguePrice(rawPrice),
        source_price_label: String(rawPrice).replace(/\s+/g, ' ').trim().slice(0, 60),
        free_shipping_flag: Number(item.addMarkStatus) === 1
      };
    }).filter(item => item.id && item.title);
    const totalRecords = Number(result.total_records) || products.length;
    const pageSize = Number(result.page_size) || size;
    const currentPage = Number(result.page) || page;
    return json(res, 200, {
      supplier: 'cjdropshipping',
      results: products,
      page: currentPage,
      page_size: pageSize,
      total_records: totalRecords,
      has_more: currentPage * pageSize < totalRecords,
      live_api: true,
      verified_only: true,
      verified_warehouse_filter: 1,
      imported: false
    });
  } catch (error) {
    return json(res, 502, { error: error.message || 'CJdropshipping product search failed.' });
  }
};

module.exports.exactCataloguePrice = exactCataloguePrice;
