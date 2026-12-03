'use strict';

const { json, requireAdmin } = require('../../_supabase');
const { getCjClient } = require('./_client');
const { verifiedInventoryForVariant } = require('../../../lib/suppliers/cjdropshipping-client');

module.exports = async function(req, res) {
  const admin = await requireAdmin(req, res);
  if (!admin) return;
  if (req.method !== 'POST') return json(res, 405, { error: 'Method not allowed' });
  if (!process.env.CJ_API_KEY) {
    return json(res, 503, { error: 'CJdropshipping is not connected. Configure CJ_API_KEY as a backend secret.' });
  }
  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
    const result = await getCjClient().getProductDetails({
      productId: body.product_id,
      countryCode: body.stock_country
    });
    const product = result.product;
    const liveInventory = await getCjClient().getInventoryByProductId({ productId: product.pid || body.product_id });
    const inventoryRows = liveInventory.inventory.variantInventories || [];
    const variants = (Array.isArray(product.variants) ? product.variants : []).map(variant => {
      const variantId = String(variant.vid || '');
      const countries = [];
      for (const row of inventoryRows) {
        const entries = Array.isArray(row.inventory) ? row.inventory : [];
        for (const entry of entries) {
          const countryCode = String(entry.countryCode || '').trim().toUpperCase();
          if (!/^[A-Z]{2}$/.test(countryCode) || Number(entry.verifiedWarehouse) !== 1) continue;
          const available = verifiedInventoryForVariant(liveInventory.inventory, variantId, countryCode);
          if (available === null) continue;
          if (!countries.some(item => item.country_code === countryCode)) {
            countries.push({ country_code: countryCode, available, verified_warehouse: 1 });
          }
        }
      }
      return {
        id: variantId,
        sku: String(variant.variantSku || ''),
        name: String(variant.variantNameEn || variant.variantKey || variant.variantSku || ''),
        image_url: /^https:\/\//i.test(String(variant.variantImage || '')) ? variant.variantImage : '',
        price_usd: Number(variant.variantSellPrice),
        weight_g: Number(variant.variantWeight || 0),
        inventories: countries
      };
    }).filter(variant => variant.id && Number.isFinite(variant.price_usd) && variant.price_usd > 0);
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
      inventory_request_id: liveInventory.request_id,
      imported: false
    });
  } catch (error) {
    return json(res, 502, { error: error.message || 'CJdropshipping product details failed.' });
  }
};
