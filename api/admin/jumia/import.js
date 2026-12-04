'use strict';

const crypto = require('node:crypto');
const { json, requireAdmin, supa } = require('../../_supabase');
const { normalizeDraft } = require('../product-imports');
const { fetchJumiaProduct } = require('./_client');

const MAX_RAW_DATA = 50000;

module.exports = async function(req, res) {
  const admin = await requireAdmin(req, res);
  if (!admin) return;
  if (req.method !== 'POST') return json(res, 405, { error: 'Method not allowed' });

  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
    const sourceUrl = String(body.source_url || '').trim();
    const exchangeRate = Number(body.exchange_rate);
    const shippingCost = Number(body.shipping_cost == null ? 0 : body.shipping_cost);
    if (!Number.isFinite(exchangeRate) || exchangeRate <= 0 || exchangeRate > 100000000) {
      return json(res, 400, { error: 'Enter a valid Jumia currency-to-NGN exchange rate.' });
    }
    if (!Number.isFinite(shippingCost) || shippingCost < 0 || shippingCost > 1000000000) {
      return json(res, 400, { error: 'Enter a valid shipping cost in the product currency.' });
    }

    const product = await fetchJumiaProduct(sourceUrl);
    if (!product.price || !product.currency) throw new Error('Jumia did not provide a usable product price.');
    const externalId = 'jumia_' + crypto.createHash('sha256').update(product.source_url).digest('hex').slice(0, 64);
    const rawData = {
      source_provider: 'jumia',
      product_id: String(product.product_id || '').slice(0, 150),
      source_title: product.title,
      source_original_price: product.original_price || null,
      availability_status: product.availability_status,
      stock_quantity_verified: Boolean(product.stock_quantity_verified),
      stock_estimated: !product.stock_quantity_verified && product.stock > 0,
      images: Array.isArray(product.images) ? product.images.slice(0, 12) : [],
      variants: Array.isArray(product.variants) ? product.variants.slice(0, 100) : [],
      specifications: Array.isArray(product.specifications) ? product.specifications.slice(0, 40) : [],
      extracted_at: new Date().toISOString()
    };
    if (JSON.stringify(rawData).length > MAX_RAW_DATA) throw new Error('Jumia product data is too large to store in a review draft.');

    const normalized = normalizeDraft({
      supplier: 'other',
      supplier_product_id: externalId,
      source_url: product.source_url,
      title: product.title,
      description: product.description || product.title,
      category: product.category,
      brand: product.brand || '',
      image_url: product.images[0] || '',
      source_cost: product.price,
      shipping_cost: shippingCost,
      stock: product.stock,
      currency: product.currency,
      exchange_rate: exchangeRate,
      raw_data: rawData
    });
    normalized.raw_data = rawData;

    const saved = await supa('/rest/v1/product_import_drafts?on_conflict=supplier,supplier_product_id', {
      method: 'POST',
      headers: { Prefer: 'resolution=ignore-duplicates,return=representation' },
      body: JSON.stringify([normalized])
    }, true);
    if (!saved.ok) throw new Error('Could not save the Jumia product to ShopMore review drafts: ' + (await saved.text()).slice(0, 220));
    const inserted = await saved.json();
    if (!inserted.length) {
      return json(res, 200, {
        supplier: 'jumia', imported: 0, skipped_duplicates: 1,
        status: 'duplicate', published: false, order_created: false
      });
    }
    return json(res, 201, {
      supplier: 'jumia', imported: 1, skipped_duplicates: 0,
      id: inserted[0].id, status: 'pending', published: false, order_created: false,
      stock_quantity_verified: Boolean(product.stock_quantity_verified),
      availability_status: product.availability_status,
      has_original_price: Boolean(product.original_price && product.original_price > product.price)
    });
  } catch (error) {
    return json(res, error.status || 400, { error: error.message || 'Could not import this Jumia product.' });
  }
};
