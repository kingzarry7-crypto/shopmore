'use strict';

const { json, requireAdmin } = require('../../_supabase');
const { getCjClient } = require('./_client');
const { verifiedInventoryForVariant } = require('../../../lib/suppliers/cjdropshipping-client');

function inventorySummaryForVariant(inventoryData, variantId) {
  const variants = inventoryData && Array.isArray(inventoryData.variantInventories)
    ? inventoryData.variantInventories : [];
  const variant = variants.find(item => String(item.vid || '') === String(variantId || ''));
  const entries = variant && Array.isArray(variant.inventory) ? variant.inventory : [];
  const totals = new Map();
  for (const entry of entries) {
    const countryCode = String(entry.countryCode || '').trim().toUpperCase();
    const quantity = Number(entry.totalInventory);
    if (!/^[A-Z]{2}$/.test(countryCode) || !Number.isSafeInteger(quantity) || quantity < 0) continue;
    const rawStatus = Number(entry.verifiedWarehouse);
    const verificationStatus = rawStatus === 1 ? 'verified' : rawStatus === 2 ? 'unverified' : 'unknown';
    const key = countryCode + ':' + verificationStatus;
    const current = totals.get(key) || { country_code: countryCode, available: 0, verification_status: verificationStatus };
    current.available += quantity;
    if (!Number.isSafeInteger(current.available)) continue;
    totals.set(key, current);
  }
  return Array.from(totals.values()).sort((a, b) =>
    a.country_code.localeCompare(b.country_code) || a.verification_status.localeCompare(b.verification_status)
  );
}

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
      const inventorySummary = inventorySummaryForVariant(liveInventory.inventory, variantId);
      const countries = inventorySummary
        .filter(item => item.verification_status === 'verified' && item.available > 0)
        .map(item => ({ country_code: item.country_code, available: item.available, verified_warehouse: 1 }));
      return {
        id: variantId,
        sku: String(variant.variantSku || ''),
        name: String(variant.variantNameEn || variant.variantKey || variant.variantSku || ''),
        image_url: /^https:\/\//i.test(String(variant.variantImage || '')) ? variant.variantImage : '',
        price_usd: Number(variant.variantSellPrice),
        weight_g: Number(variant.variantWeight || 0),
        inventories: countries,
        inventory_summary: inventorySummary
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

module.exports.inventorySummaryForVariant = inventorySummaryForVariant;
