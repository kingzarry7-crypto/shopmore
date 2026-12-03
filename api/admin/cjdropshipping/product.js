'use strict';

const { json, requireAdmin } = require('../../_supabase');
const { createCjClient } = require('../../../lib/suppliers/cjdropshipping-client');

module.exports = async function(req, res) {
  const admin = await requireAdmin(req, res);
  if (!admin) return;
  if (req.method !== 'POST') return json(res, 405, { error: 'Method not allowed' });
  if (!process.env.CJ_API_KEY) {
    return json(res, 503, { error: 'CJdropshipping is not connected. Configure CJ_API_KEY as a backend secret.' });
  }
  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
    const result = await createCjClient({ apiKey: process.env.CJ_API_KEY }).getProductDetails({
      productId: body.product_id,
      countryCode: body.stock_country
    });
    const product = result.product;
    const variants = (Array.isArray(product.variants) ? product.variants : []).map(variant => ({
      id: String(variant.vid || ''),
      sku: String(variant.variantSku || ''),
      name: String(variant.variantNameEn || variant.variantKey || variant.variantSku || ''),
      image_url: /^https:\/\//i.test(String(variant.variantImage || '')) ? variant.variantImage : '',
      price_usd: Number(variant.variantSellPrice),
      weight_g: Number(variant.variantWeight || 0),
      inventories: (Array.isArray(variant.inventories) ? variant.inventories : []).map(inventory => ({
        country_code: String(inventory.countryCode || '').toUpperCase(),
        available: Number(inventory.totalInventory || 0),
        verified_warehouse: Number(inventory.verifiedWarehouse || 0)
      })).filter(inventory => /^[A-Z]{2}$/.test(inventory.country_code))
    })).filter(variant => variant.id && Number.isFinite(variant.price_usd) && variant.price_usd > 0);
    return json(res, 200, {
      supplier: 'cjdropshipping',
      product: {
        id: String(product.pid || ''),
        title: String(product.productNameEn || '').trim(),
        sku: String(product.productSku || ''),
        description: String(product.description || '').trim(),
        category: String(product.categoryName || ''),
        image_url: /^https:\/\//i.test(String(product.bigImage || '')) ? product.bigImage : '',
        images: (Array.isArray(product.productImageSet) ? product.productImageSet : []).filter(url => /^https:\/\//i.test(String(url)))
      },
      variants,
      request_id: result.request_id,
      imported: false
    });
  } catch (error) {
    return json(res, 502, { error: error.message || 'CJdropshipping product details failed.' });
  }
};
