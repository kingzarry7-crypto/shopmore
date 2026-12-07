'use strict';

const { json, requireAdmin, supa } = require('../../_supabase');
const { getCjClient } = require('./_client');
const { verifiedInventoryForVariant } = require('../../../lib/suppliers/cjdropshipping-client');
const { parseCjVariantAttributes, stripVariantOptionLines } = require('../../../lib/suppliers/cjdropshipping-variants');

const TARGET_SLUG = '14-pockets-summer-new-men-us-tactical-hiking-fishing-vest-mens-photographer-waistcoat-mesh-cargo-sle-e1b729';

function originalSupplierPrice(item) {
  if (!item || typeof item !== 'object') return 0;
  const fields = ['variantOriginalPrice', 'variantRetailPrice', 'variantCompareAtPrice', 'originalPrice', 'retailPrice', 'compareAtPrice', 'listPrice', 'marketPrice'];
  for (const field of fields) {
    const value = Number(item[field]);
    if (item[field] != null && item[field] !== '' && Number.isFinite(value) && value > 0) return value;
  }
  return 0;
}

function uniqueImages(product) {
  const description = String(product.description || '');
  const embedded = Array.from(description.matchAll(/<img\b[^>]*\bsrc\s*=\s*\\?["'](https:\/\/[^"'\\\s>]+)\\?["']/gi), match => match[1]);
  return Array.from(new Set([...(Array.isArray(product.productImageSet) ? product.productImageSet : []), product.bigImage, ...embedded]
    .filter(value => typeof value === 'string' && /^https:\/\//i.test(value)))).slice(0, 12);
}

function attributeKey(attributes) {
  return Object.keys(attributes).sort().map(key => key.toLowerCase() + '=' + String(attributes[key]).trim().toLowerCase()).join('|');
}

module.exports = async function(req, res) {
  const admin = await requireAdmin(req, res);
  if (!admin) return;
  if (req.method !== 'POST') return json(res, 405, { error: 'Method not allowed' });
  if (!process.env.CJ_API_KEY) return json(res, 503, { error: 'CJdropshipping is not connected.' });

  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
    const productId = String(body.product_id || '').trim();
    if (!productId) return json(res, 400, { error: 'Product ID is required.' });

    const productResponse = await supa('/rest/v1/products?id=eq.' + encodeURIComponent(productId) + '&select=id,slug,title,brand,description,images,image_url', {}, true);
    if (!productResponse.ok) throw new Error('Could not load the ShopMore product.');
    const products = await productResponse.json();
    const shopProduct = products[0];
    if (!shopProduct || shopProduct.slug !== TARGET_SLUG) return json(res, 404, { error: 'This CJ variant refresh is restricted to the matching published vest listing.' });

    const draftResponse = await supa('/rest/v1/product_import_drafts?select=id,supplier_product_id,exchange_rate,raw_data&supplier=eq.cjdropshipping&status=eq.approved&product_id=eq.' + encodeURIComponent(productId) + '&order=created_at.desc&limit=1', {}, true);
    if (!draftResponse.ok) throw new Error('Could not find the approved CJ source record for this product.');
    const drafts = await draftResponse.json();
    const draft = drafts[0];
    if (!draft) return json(res, 404, { error: 'The approved CJ source record is missing. No product data was changed.' });

    const raw = draft.raw_data && typeof draft.raw_data === 'object' ? draft.raw_data : {};
    const cjProductId = String(raw.cj_product_id || String(raw.product_id || draft.supplier_product_id || '').split(':')[0]).trim();
    const origin = String(raw.origin_country || '').trim().toUpperCase();
    const exchangeRate = Number(draft.exchange_rate);
    if (!cjProductId || !/^[A-Z]{2}$/.test(origin) || !Number.isFinite(exchangeRate) || exchangeRate <= 0) {
      return json(res, 409, { error: 'The saved CJ product ID, verified stock origin or exchange rate is incomplete. No product data was changed.' });
    }

    const client = getCjClient();
    const details = await client.getProductDetails({ productId: cjProductId, countryCode: origin });
    const supplierProduct = details.product;
    const supplierVariants = Array.isArray(supplierProduct.variants) ? supplierProduct.variants.slice(0, 100) : [];
    if (!supplierVariants.length) return json(res, 409, { error: 'CJ returned no live variants. No product data was changed.' });

    const inventory = await client.getInventoryByProductId({ productId: cjProductId });
    const payload = [];
    const draftVariants = [];
    const seenSkus = new Set();
    const seenAttributes = new Set();

    for (let index = 0; index < supplierVariants.length; index++) {
      const variant = supplierVariants[index];
      const id = String(variant.vid || '').trim();
      const sku = String(variant.variantSku || id).trim().slice(0, 100);
      const sourceCost = Number(variant.variantSellPrice || supplierProduct.sellPrice);
      const attributes = parseCjVariantAttributes(variant, supplierProduct.description);
      if (!id || !sku || !Number.isFinite(sourceCost) || sourceCost <= 0) {
        return json(res, 409, { error: 'CJ returned a variant without a valid ID, SKU or price. No product data was changed.' });
      }
      if (!attributes.Color || !attributes.Size) {
        return json(res, 409, { error: 'CJ variant ' + (sku || id) + ' could not be matched to both its real colour and size. No variants were written.' });
      }
      const signature = attributeKey(attributes);
      if (seenSkus.has(sku) || seenAttributes.has(signature)) {
        return json(res, 409, { error: 'CJ returned duplicate SKU or colour/size combinations. No variants were written.' });
      }
      seenSkus.add(sku);
      seenAttributes.add(signature);
      const verifiedStock = verifiedInventoryForVariant(inventory.inventory, id, origin);
      const stock = verifiedStock === null ? 0 : verifiedStock;
      const originalSourceCost = originalSupplierPrice(variant) || originalSupplierPrice(supplierProduct);
      const price = Math.round(sourceCost * exchangeRate * 1.5 * 100) / 100;
      const oldPrice = originalSourceCost > sourceCost
        ? Math.ceil(originalSourceCost * exchangeRate * 1.5) : 0;
      if (!Number.isFinite(price) || price <= 0 || price > 999999999) {
        return json(res, 409, { error: 'A CJ variant price is outside ShopMore supported limits. No variants were written.' });
      }
      payload.push({
        product_id: productId, sku, attributes, price, old_price: oldPrice > price ? oldPrice : 0,
        stock, active: true, sort_order: index
      });
      draftVariants.push({
        id, sku, title: String(variant.variantNameEn || variant.variantKey || sku),
        attributes, source_cost: sourceCost, original_source_cost: originalSourceCost, currency: 'USD', stock,
        image_url: String(variant.variantImage || '')
      });
    }

    const existingResponse = await supa('/rest/v1/product_variants?select=id,sku&product_id=eq.' + encodeURIComponent(productId), {}, true);
    if (!existingResponse.ok) throw new Error('Could not check existing product options.');
    const existing = await existingResponse.json();

    const saved = await supa('/rest/v1/product_variants?on_conflict=product_id,sku', {
      method: 'POST',
      headers: { Prefer: 'resolution=merge-duplicates,return=representation' },
      body: JSON.stringify(payload)
    }, true);
    if (!saved.ok) throw new Error('Could not save verified CJ variants: ' + (await saved.text()).slice(0, 220));

    const liveSkus = new Set(payload.map(item => item.sku));
    for (const old of existing) {
      if (!liveSkus.has(String(old.sku || ''))) {
        const retired = await supa('/rest/v1/product_variants?id=eq.' + encodeURIComponent(old.id), {
          method: 'PATCH', body: JSON.stringify({ active: false })
        }, true);
        if (!retired.ok) throw new Error('New variants were saved, but an obsolete option could not be disabled.');
      }
    }

    const images = uniqueImages(supplierProduct);
    const productUpdate = {
      stock: payload.reduce((sum, item) => sum + item.stock, 0),
      options: Array.from(new Set(payload.map(item => item.attributes.Size))),
      colors: Array.from(new Set(payload.map(item => item.attributes.Color))),
      description: stripVariantOptionLines(String(supplierProduct.description || shopProduct.description || ''), true).slice(0, 1500),
      images: images.length ? images : (Array.isArray(shopProduct.images) ? shopProduct.images : []),
      image_url: images[0] || shopProduct.image_url || ''
    };
    const verifiedBrand = String(supplierProduct.brandName || supplierProduct.brand || '').trim().slice(0, 80);
    if (verifiedBrand) productUpdate.brand = verifiedBrand;

    const updated = await supa('/rest/v1/products?id=eq.' + encodeURIComponent(productId), {
      method: 'PATCH', body: JSON.stringify(productUpdate)
    }, true);
    if (!updated.ok) throw new Error('Variants were saved, but product description/gallery metadata could not be refreshed: ' + (await updated.text()).slice(0, 180));

    const draftSnapshot = {
      ...raw,
      variants: draftVariants,
      description: productUpdate.description,
      images: productUpdate.images
    };
    const draftSaved = await supa('/rest/v1/product_import_drafts?id=eq.' + encodeURIComponent(draft.id), {
      method: 'PATCH',
      body: JSON.stringify({ source_stock: productUpdate.stock, raw_data: draftSnapshot })
    }, true);
    if (!draftSaved.ok) throw new Error('Product options were refreshed, but the CJ source snapshot could not be updated: ' + (await draftSaved.text()).slice(0, 180));

    return json(res, 200, {
      success: true,
      product_id: productId,
      variants: payload.length,
      in_stock_variants: payload.filter(item => item.stock > 0).length,
      brand: verifiedBrand || shopProduct.brand || '',
      message: 'Verified CJ colour and size options refreshed. Product price and base stock were not changed.'
    });
  } catch (error) {
    return json(res, 502, { error: error.message || 'Could not refresh CJ product variants.' });
  }
};

module.exports.originalSupplierPrice = originalSupplierPrice;
module.exports.uniqueImages = uniqueImages;
module.exports.attributeKey = attributeKey;
