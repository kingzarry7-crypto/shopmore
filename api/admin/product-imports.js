const { json, requireAdmin, supa } = require('../_supabase');
const SUPPLIERS = new Set(['aliexpress', 'cjdropshipping', 'alibaba', 'other']);
const { mapShopMoreCategory } = require('../../lib/suppliers/shopmore-categories');
const MAX_BATCH = 100;
const MAX_DB_AMOUNT = 999999999999.99;
function clean(value, max = 1500) { return String(value == null ? '' : value).trim().slice(0, max); }
function safeHttps(value, label) {
  const text = clean(value, 1000);
  if (!text) return '';
  let url;
  try { url = new URL(text); } catch { throw new Error(label + ' must be a valid HTTPS URL.'); }
  if (url.protocol !== 'https:' || url.username || url.password) throw new Error(label + ' must use HTTPS and cannot contain credentials.');
  return url.toString();
}
function slugify(value) { return clean(value, 150).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 100); }
function money(value, label) {
  const amount = Number(value);
  if (!Number.isFinite(amount) || amount < 0 || amount > 1000000000) throw new Error(label + ' must be a valid non-negative amount.');
  return Math.round(amount * 100) / 100;
}
function normalizeDraft(raw) {
  const supplier = clean(raw.supplier, 40).toLowerCase();
  if (!SUPPLIERS.has(supplier)) throw new Error('Choose a supported supplier.');
  const title = clean(raw.title, 150), description = clean(raw.description, 1500), sourceCategory = clean(raw.category, 120);
  const category = mapShopMoreCategory(sourceCategory, title, description);
  if (!title || !description || !category) throw new Error('Every imported product needs a title, description and category.');
  const sourceCost = money(raw.source_cost, 'Supplier cost'), shippingCost = money(raw.shipping_cost || 0, 'Shipping cost');
  if (sourceCost <= 0) throw new Error('Supplier cost must be greater than zero.');
  const currency = clean(raw.currency || 'NGN', 8).toUpperCase();
  if (!/^[A-Z]{3}$/.test(currency)) throw new Error('Supplier currency must be a three-letter ISO code.');
  const exchangeRate = Number(raw.exchange_rate == null ? 1 : raw.exchange_rate);
  if (!Number.isFinite(exchangeRate) || exchangeRate <= 0 || exchangeRate > 100000000) throw new Error('Enter a valid currency-to-NGN exchange rate.');
  const sourceStock = Number(raw.stock == null || raw.stock === '' ? 0 : raw.stock);
  if (!Number.isInteger(sourceStock) || sourceStock < 0 || sourceStock > 1000000) throw new Error('Supplier stock must be a whole number from 0 to 1,000,000.');
  const landedCost = Math.round(sourceCost * exchangeRate * 100) / 100;
  const suggestedPrice = Math.ceil(landedCost * 1.5);
  if (!Number.isFinite(landedCost) || !Number.isFinite(suggestedPrice) ||
      landedCost < 0 || suggestedPrice <= 0 ||
      landedCost > MAX_DB_AMOUNT || suggestedPrice > MAX_DB_AMOUNT) {
    throw new Error('Calculated landed cost or selling price exceeds the database amount range.');
  }
  return {
    supplier, supplier_product_id: clean(raw.supplier_product_id, 180) || null,
    source_url: safeHttps(raw.source_url, 'Product source link'), title, description, category,
    brand: clean(raw.brand, 80), image_url: safeHttps(raw.image_url, 'Product image link'),
    source_cost: sourceCost, shipping_cost: shippingCost, source_stock: sourceStock,
    currency, exchange_rate: exchangeRate,
    landed_cost: landedCost, markup_percent: 50, suggested_price: suggestedPrice,
    raw_data: raw.raw_data && typeof raw.raw_data === 'object' ? raw.raw_data : {}
  };
}
function resolvePublishPrices(draft, body, hasVariants, calculatedOldPrice) {
  const hasOverride = Object.prototype.hasOwnProperty.call(body, 'sale_price') || Object.prototype.hasOwnProperty.call(body, 'old_price');
  if (hasOverride && hasVariants) throw new Error('Set selectable option prices in the product editor after publishing; product-level price overrides do not apply to variants.');
  const price = hasOverride ? Number(body.sale_price) : Number(draft.suggested_price);
  const oldPrice = hasOverride ? Number(body.old_price || 0) : Number(calculatedOldPrice || 0);
  if (!Number.isFinite(price) || price <= 0 || price > MAX_DB_AMOUNT || !Number.isFinite(oldPrice) || oldPrice < 0 || oldPrice > MAX_DB_AMOUNT || (oldPrice > 0 && oldPrice <= price)) {
    throw new Error('Enter a valid sale price and an original price that is higher than the sale price, or leave the original price blank.');
  }
  return { price: Math.round(price * 100) / 100, old_price: oldPrice > price ? Math.round(oldPrice * 100) / 100 : 0 };
}
async function readDraft(id) {
  const response = await supa('/rest/v1/product_import_drafts?id=eq.' + encodeURIComponent(id) + '&select=*', {}, true);
  if (!response.ok) throw new Error('Could not load the import draft.');
  return (await response.json())[0] || null;
}

const { revalidateSupplierDraft, snapshotChanged } = require('./_supplier-draft-revalidation');
module.exports = async function(req, res) {
  const admin = await requireAdmin(req, res);
  if (!admin) return;
  try {
    if (req.method === 'GET') {
      const response = await supa('/rest/v1/product_import_drafts?select=*&order=created_at.desc&limit=250', {}, true);
      if (!response.ok) throw new Error('Could not load imported products.');
      return json(res, 200, { drafts: await response.json() });
    }
    if (req.method === 'POST') {
      const body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
      if (!Array.isArray(body.products) || !body.products.length || body.products.length > MAX_BATCH) return json(res, 400, { error: 'Upload between 1 and 100 products per CSV batch.' });
      const rows = body.products.map(item => normalizeDraft({ ...item, supplier: body.supplier }));
      const response = await supa('/rest/v1/product_import_drafts?on_conflict=supplier,supplier_product_id', {
        method: 'POST', headers: { Prefer: 'resolution=ignore-duplicates,return=representation' }, body: JSON.stringify(rows)
      }, true);
      if (!response.ok) throw new Error('Could not save import drafts: ' + (await response.text()).slice(0, 240));
      const inserted = await response.json();
      return json(res, 201, { imported: inserted.length, skipped_duplicates: rows.length - inserted.length });
    }
    if (req.method === 'DELETE') {
      const body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
      const ids = Array.isArray(body.ids) ? [...new Set(body.ids.map(value => clean(value, 80)).filter(Boolean))] : [];
      if (!ids.length || ids.length > MAX_BATCH) return json(res, 400, { error: 'Select between 1 and 100 unpublished drafts to delete.' });
      const response = await supa('/rest/v1/product_import_drafts?id=in.(' + ids.map(encodeURIComponent).join(',') + ')&status=in.(pending,rejected)', {
        method: 'DELETE', headers: { Prefer: 'return=representation' }
      }, true);
      if (!response.ok) throw new Error('Could not delete unpublished import drafts.');
      const deleted = await response.json();
      return json(res, 200, { deleted: deleted.length });
    }
    if (req.method === 'PATCH') {
      const body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
      const id = clean(body.id, 80), action = clean(body.action, 20);
      if (!id || !['publish', 'approve', 'reject'].includes(action)) return json(res, 400, { error: 'A draft ID and publish/reject action are required.' });
      const draft = await readDraft(id);
      if (!draft) return json(res, 404, { error: 'Import draft not found.' });
      if (draft.status !== 'pending') return json(res, 409, { error: 'This draft has already been reviewed.' });
      if (action === 'reject') {
        const rejected = await supa('/rest/v1/product_import_drafts?id=eq.' + encodeURIComponent(id) + '&status=eq.pending', {
          method: 'PATCH', headers: { Prefer: 'return=representation' },
          body: JSON.stringify({ status: 'rejected', reviewed_at: new Date().toISOString(), reviewed_by: admin.user.id })
        }, true);
        if (!rejected.ok) throw new Error('Could not reject this draft.');
        if (!(await rejected.json()).length) return json(res, 409, { error: 'This draft was already reviewed.' });
        return json(res, 200, { status: 'rejected' });
      }
      let refreshedSnapshot;
      try {
        refreshedSnapshot = await revalidateSupplierDraft(draft);
      } catch (error) {
        return json(res, error.status || 503, { error: error.message || 'Could not verify current supplier data. This draft remains pending.' });
      }
      if (refreshedSnapshot) {
        if (snapshotChanged(draft, refreshedSnapshot) || Number(refreshedSnapshot.source_stock) < 1) {
          const refreshed = await supa('/rest/v1/product_import_drafts?id=eq.' + encodeURIComponent(id) + '&status=eq.pending', {
            method: 'PATCH',
            headers: { Prefer: 'return=representation' },
            body: JSON.stringify(refreshedSnapshot)
          }, true);
          if (!refreshed.ok) return json(res, 503, { error: 'Supplier data changed, but ShopMore could not refresh the pending draft. Do not publish it; refresh the review queue and try again.' });
          if (!(await refreshed.json()).length) return json(res, 409, { error: 'This draft was reviewed while supplier data was being checked.' });
          return json(res, 409, {
            error: Number(refreshedSnapshot.source_stock) < 1
              ? 'Supplier stock is now zero. The draft was refreshed but cannot be published until stock is available.'
              : 'Supplier price, stock or freight changed. The draft has been refreshed; review the new values before publishing it.',
            refreshed: true,
            published: false
          });
        }
      }
      const claim = await supa('/rest/v1/product_import_drafts?id=eq.' + encodeURIComponent(id) + '&status=eq.pending', {
        method: 'PATCH', headers: { Prefer: 'return=representation' }, body: JSON.stringify({ status: 'publishing' })
      }, true);
      if (!claim.ok) throw new Error('Could not reserve this draft for publishing.');
      if (!(await claim.json()).length) return json(res, 409, { error: 'This draft is already being reviewed.' });
      try {
        const productId = 'imp_' + String(draft.id).replace(/[^a-zA-Z0-9]/g, '').slice(0, 48);
        const rawData = draft.raw_data && typeof draft.raw_data === 'object' ? draft.raw_data : {};
        const images = (Array.isArray(rawData.images) ? rawData.images : [draft.image_url])
          .filter(value => typeof value === 'string' && /^https:\/\/[^\s]+$/i.test(value))
          .filter((value, index, all) => all.indexOf(value) === index).slice(0, 12);
        const normalizedVariantRows = normalizeImportedVariants(draft, productId);
        const variantAttributeKey = variant => JSON.stringify(Object.entries(variant.attributes || {}).sort(([a], [b]) => a.localeCompare(b)));
        const variantRows = [...new Map(normalizedVariantRows.map(variant => [variantAttributeKey(variant), variant])).values()];
        const originalSourcePrice = Number(rawData.source_original_price || 0);
        const productPrices = originalSourcePrice > Number(draft.source_cost || 0)
          ? calculateImportedSellingPrices(draft.source_cost, originalSourcePrice, draft.shipping_cost, draft.exchange_rate)
          : { old_price: 0 };
        const resolvedPrices = resolvePublishPrices(draft, body, variantRows.length > 0, productPrices.old_price);
        const product = {
          id: productId, slug: slugify(draft.title) + '-' + productId.slice(-6).toLowerCase(),
          title: draft.title, category: draft.category, brand: draft.brand || '', description: draft.description,
          price: resolvedPrices.price, old_price: resolvedPrices.old_price, manual_sales_count: 0,
          rating: 0, reviews: 0, badge: 'New', options: [], colors: [],
          image_url: images[0] || draft.image_url || '', images: images.length ? images : (draft.image_url ? [draft.image_url] : []),
          stock: variantRows.length ? variantRows.reduce((sum, item) => sum + item.stock, 0) : Number(draft.source_stock || 0), active: true
        };
        const existingProduct = await supa('/rest/v1/products?id=eq.' + encodeURIComponent(productId) + '&select=*', {}, true);
        if (!existingProduct.ok) throw new Error('Could not check whether this draft was already published.');
        let saved = (await existingProduct.json())[0] || null;
        if (!saved) {
          const created = await supa('/rest/v1/products', {
            method: 'POST', headers: { Prefer: 'return=representation' }, body: JSON.stringify(product)
          }, true);
          if (!created.ok) throw new Error('Product publishing failed: ' + (await created.text()).slice(0, 220));
          saved = (await created.json())[0];
        }
        if (variantRows.length) {
          const existingVariantsResponse = await supa('/rest/v1/product_variants?product_id=eq.' + encodeURIComponent(productId) + '&select=id,sku,attributes&limit=200', {}, true);
          if (!existingVariantsResponse.ok) throw new Error('Could not check existing product options before publishing.');
          const existingVariants = await existingVariantsResponse.json();
          const existingBySku = new Map(existingVariants.map(item => [String(item.sku || ''), item]));
          const existingByAttributes = new Map(existingVariants.map(item => [variantAttributeKey(item), item]));
          const incomingSkus = new Set(variantRows.map(item => String(item.sku || '')));
          const matchedExisting = new Set();
          const updates = [];
          const inserts = [];
          for (const variant of variantRows) {
            const existing = existingBySku.get(String(variant.sku || '')) || existingByAttributes.get(variantAttributeKey(variant));
            if (existing && !matchedExisting.has(String(existing.id))) {
              matchedExisting.add(String(existing.id));
              updates.push({ variant, existing });
            } else {
              inserts.push(variant);
            }
          }
          for (const { variant, existing } of updates) {
            const updated = await supa('/rest/v1/product_variants?id=eq.' + encodeURIComponent(existing.id), {
              method: 'PATCH', headers: { Prefer: 'return=minimal' },
              body: JSON.stringify({ attributes: variant.attributes, price: variant.price, old_price: variant.old_price, stock: variant.stock, active: true, sort_order: variant.sort_order })
            }, true);
            if (!updated.ok) throw new Error('Product saved but an existing supplier option could not be refreshed: ' + (await updated.text()).slice(0, 180));
          }
          if (inserts.length) {
            const createdVariants = await supa('/rest/v1/product_variants', {
              method: 'POST', headers: { Prefer: 'return=representation' }, body: JSON.stringify(inserts)
            }, true);
            if (!createdVariants.ok) throw new Error('Product saved but its supplier options could not be created: ' + (await createdVariants.text()).slice(0, 220));
          }
          for (const existing of existingVariants) {
            if (!incomingSkus.has(String(existing.sku || '')) && !matchedExisting.has(String(existing.id))) {
              const retired = await supa('/rest/v1/product_variants?id=eq.' + encodeURIComponent(existing.id), {
                method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ active: false })
              }, true);
              if (!retired.ok) throw new Error('Product saved but an obsolete supplier option could not be disabled.');
            }
          }
          saved.variants = variantRows;
        }
        const done = await supa('/rest/v1/product_import_drafts?id=eq.' + encodeURIComponent(id), {
          method: 'PATCH', headers: { Prefer: 'return=minimal' },
          body: JSON.stringify({ status: 'approved', product_id: saved.id, reviewed_at: new Date().toISOString(), reviewed_by: admin.user.id })
        }, true);
        if (!done.ok) throw new Error('Product was created but the import record could not be updated. Check the product before retrying.');
        return json(res, 200, { status: 'published', product: saved });
      } catch (error) {
        await supa('/rest/v1/product_import_drafts?id=eq.' + encodeURIComponent(id) + '&status=eq.publishing', {
          method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ status: 'pending' })
        }, true).catch(() => null);
        throw error;
      }
    }
    return json(res, 405, { error: 'Method not allowed' });
  } catch (error) {
    return json(res, error.status || 400, { error: error.message || 'Product import failed.' });
  }
};

function calculateImportedSellingPrices(sourceCostValue, originalSourceCostValue, shippingCostValue, exchangeRateValue) {
  const sourceCost = Number(sourceCostValue);
  const originalSourceCost = Number(originalSourceCostValue || 0);
  const shippingCost = Number(shippingCostValue || 0);
  const exchangeRate = Number(exchangeRateValue);
  if (![sourceCost, shippingCost, exchangeRate].every(Number.isFinite) ||
      sourceCost <= 0 || shippingCost < 0 || exchangeRate <= 0) {
    throw new Error('Supplier sale price, shipping and exchange rate must be valid numbers.');
  }
  const landedCost = Math.round(sourceCost * exchangeRate * 100) / 100;
  const salePrice = Math.ceil(landedCost * 1.5);
  const originalLandedCost = originalSourceCost > sourceCost
    ? Math.round(originalSourceCost * exchangeRate * 100) / 100 : 0;
  const markedUpOriginal = originalLandedCost > landedCost ? Math.ceil(originalLandedCost * 1.5) : 0;
  const oldPrice = markedUpOriginal > salePrice ? markedUpOriginal : 0;
  if (!Number.isFinite(salePrice) || salePrice <= 0 || salePrice > MAX_DB_AMOUNT ||
      !Number.isFinite(oldPrice) || oldPrice > MAX_DB_AMOUNT) {
    throw new Error('Calculated product sale or original price exceeds the supported database amount range.');
  }
  return { landed_cost: landedCost, price: salePrice, old_price: oldPrice };
}

function normalizeImportedVariants(draft, productId) {
  const raw = draft && draft.raw_data && typeof draft.raw_data === 'object' ? draft.raw_data : {};
  const source = Array.isArray(raw.variants) ? raw.variants.slice(0, 100) : [];
  const exchangeRate = Number(draft.exchange_rate);
  const draftCurrency = String(draft.currency || '').toUpperCase();
  if (!source.length) return [];
  if (!Number.isFinite(exchangeRate) || exchangeRate <= 0) throw new Error('This draft has an invalid currency conversion rate.');
  return source.map((variant, index) => {
    const sourceCost = Number(variant && (variant.source_cost == null ? variant.price : variant.source_cost));
    const variantCurrency = String(variant && variant.currency || draftCurrency).toUpperCase();
    if (!Number.isFinite(sourceCost) || sourceCost <= 0) throw new Error('A supplier variant is missing a valid source price.');
    if (variantCurrency !== draftCurrency) throw new Error('Supplier variants use different currencies. Review the source prices before publishing.');
    const attributes = {};
    const supplied = variant && variant.attributes && typeof variant.attributes === 'object' && !Array.isArray(variant.attributes) ? variant.attributes : {};
    for (const [key, value] of Object.entries(supplied).slice(0, 12)) {
      const name = clean(key, 50), text = clean(value, 100);
      if (name && text) attributes[name] = text;
    }
    if (!Object.keys(attributes).length) {
      const label = clean(variant && (variant.title || variant.name), 100);
      if (label) attributes.Option = label;
    }
    if (!Object.keys(attributes).length) throw new Error('A supplier variant is missing its option values.');
    const stock = Number(variant.stock == null ? (variant.available_stock == null ? 0 : variant.available_stock) : variant.stock);
    if (!Number.isInteger(stock) || stock < 0 || stock > 1000000) throw new Error('A supplier variant has an invalid stock quantity.');
    const originalSourceCost = Number(variant && (variant.original_source_cost || variant.original_price) || 0);
    const prices = calculateImportedSellingPrices(sourceCost, originalSourceCost, 0, exchangeRate);
    const price = prices.price, oldPrice = prices.old_price;
    if (!Number.isFinite(price) || price <= 0 || price > MAX_DB_AMOUNT || oldPrice > MAX_DB_AMOUNT) {
      throw new Error('A supplier variant sale or original price exceeds the supported amount range.');
    }
    const sku = clean(variant.sku || variant.variant_sku || variant.id, 100) || ('SM-' + String(productId).slice(-24) + '-' + (index + 1));
    return { product_id: productId, sku, attributes, price, old_price: oldPrice > price ? oldPrice : 0, stock, active: true, sort_order: index };
  });
}

module.exports.normalizeDraft = normalizeDraft;
module.exports.normalizeImportedVariants = normalizeImportedVariants;
module.exports.calculateImportedSellingPrices = calculateImportedSellingPrices;
module.exports.resolvePublishPrices = resolvePublishPrices;
