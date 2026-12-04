'use strict';

const MAX_DB_AMOUNT = 999999999999.99;

function fail(status, message) {
  const error = new Error(message);
  error.status = status;
  throw error;
}

function money(value) {
  return Math.round(Number(value) * 100) / 100;
}

function stableObject(value) {
  if (Array.isArray(value)) return value.map(stableObject);
  if (!value || typeof value !== 'object') return value;
  return Object.keys(value).sort().reduce((result, key) => {
    result[key] = stableObject(value[key]);
    return result;
  }, {});
}

function comparableVariants(value) {
  if (!Array.isArray(value)) return [];
  return value.map(item => {
    const attributes = item && item.attributes && typeof item.attributes === 'object' && !Array.isArray(item.attributes)
      ? stableObject(item.attributes) : {};
    return {
      id: String(item && (item.id || item.vid || item.sku_id) || ''),
      sku: String(item && (item.sku || item.variant_sku) || ''),
      currency: String(item && item.currency || '').toUpperCase(),
      source_cost: money(Number(item && (item.source_cost == null ? item.price : item.source_cost)) || 0),
      stock: Number(item && (item.stock == null ? item.available_stock : item.stock)) || 0,
      attributes
    };
  }).filter(item => item.id).sort((a, b) => a.id.localeCompare(b.id));
}

function snapshotChanged(draft, snapshot) {
  for (const key of ['source_cost', 'shipping_cost', 'source_stock', 'landed_cost', 'suggested_price']) {
    if (Number(draft[key] || 0) !== Number(snapshot[key] || 0)) return true;
  }
  const before = draft.raw_data || {}, after = snapshot.raw_data || {};
  const oldQuote = before.shipping_quote || before.freight_quote || {};
  const newQuote = after.shipping_quote || after.freight_quote || {};
  for (const key of ['method', 'service_name', 'origin_country', 'destination_country', 'delivery_estimate', 'quantity']) {
    if (String(oldQuote[key] == null ? '' : oldQuote[key]) !== String(newQuote[key] == null ? '' : newQuote[key])) return true;
  }
  if (before.source_provider === 'jumia' || after.source_provider === 'jumia' || Array.isArray(before.variants) || Array.isArray(after.variants)) {
    for (const key of ['availability_status', 'stock_quantity_verified', 'stock_estimated']) {
      if (String(before[key] == null ? '' : before[key]) !== String(after[key] == null ? '' : after[key])) return true;
    }
    // Supplier APIs may reorder options or change labels, image URLs and object-key order
    // between calls. Only compare identifiers, SKU, currency, item price, stock and options.
    if (JSON.stringify(comparableVariants(before.variants)) !== JSON.stringify(comparableVariants(after.variants))) return true;
  }
  return false;
}

function makeSnapshot(draft, raw, sourceCost, shippingCost, stock) {
  const exchangeRate = Number(draft.exchange_rate);
  if (!Number.isFinite(exchangeRate) || exchangeRate <= 0) fail(409, 'This supplier draft has an invalid saved exchange rate. Reject and re-import it with a valid rate.');
  const landedCost = money(sourceCost * exchangeRate);
  const suggestedPrice = Math.ceil(landedCost * 1.5);
  if (!Number.isFinite(landedCost) || !Number.isFinite(suggestedPrice) ||
      landedCost < 0 || suggestedPrice <= 0 ||
      landedCost > MAX_DB_AMOUNT || suggestedPrice > MAX_DB_AMOUNT) {
    fail(409, 'The refreshed supplier price exceeds ShopMore’s supported amount range. Do not publish this draft.');
  }
  return {
    source_cost: money(sourceCost),
    shipping_cost: money(shippingCost),
    source_stock: stock,
    landed_cost: landedCost,
    markup_percent: 50,
    suggested_price: suggestedPrice,
    raw_data: raw
  };
}

async function revalidateSupplierDraft(draft, deps = {}) {
  const raw = draft && draft.raw_data && typeof draft.raw_data === 'object' ? draft.raw_data : {};

  const compositeSupplierProductId = String(raw.product_id || draft.supplier_product_id || '').trim();
  const inferredCjProductId = String(raw.cj_product_id || compositeSupplierProductId.split(':')[0] || '').trim();
  const inferredCjVariantId = String(raw.variant_id || compositeSupplierProductId.split(':')[1] || '').trim();

  if (draft.supplier === 'cjdropshipping' && inferredCjProductId && inferredCjVariantId) {
    raw.cj_product_id = inferredCjProductId;
    raw.variant_id = inferredCjVariantId;
    try {
      const client = deps.cjClient || require('./cjdropshipping/_client').getCjClient();
      const { verifiedInventoryForVariant } = require('../../lib/suppliers/cjdropshipping-client');
      const { quoteTotalUsd } = require('./cjdropshipping/shipping-quote');
      const quote = raw.shipping_quote || {};
      const origin = String(quote.origin_country || raw.origin_country || 'CN').toUpperCase();
      const destination = String(quote.destination_country || raw.destination_country || 'NG').toUpperCase();
      const details = await client.getProductDetails({ productId: String(raw.cj_product_id), countryCode: origin });
      const variant = (Array.isArray(details.product.variants) ? details.product.variants : [])
        .find(item => String(item.vid) === String(raw.variant_id));
      if (!variant) fail(409, 'CJ no longer lists the selected variant. Reject this draft and search for the product again.');
      const live = await client.getInventoryByProductId({ productId: String(raw.cj_product_id) });
      const stock = verifiedInventoryForVariant(live.inventory, raw.variant_id, origin);
      if (stock === null) fail(409, 'CJ could not verify stock in the selected origin warehouse. This draft cannot be published.');
      let freight = null, option = null, shippingCost = 0;
      if (quote.method) {
        freight = await client.calculateFreight({
          startCountryCode: origin,
          endCountryCode: destination,
          variantId: String(raw.variant_id),
          quantity: 1,
          zip: quote.destination_postcode || undefined
        });
        const method = String(quote.method || '').trim();
        option = freight.options.find(item => String(item.logisticName || '').trim() === method);
        if (!option) fail(409, 'The saved CJ shipping service is no longer available. Reject this draft and request a fresh freight quote.');
        shippingCost = quoteTotalUsd(option);
      }
      const sourceCost = Number(variant.variantSellPrice || details.product.sellPrice);
      if (!Number.isFinite(sourceCost) || sourceCost <= 0 || shippingCost === null) {
        fail(409, 'CJ did not return a valid current item or freight price. This draft cannot be published.');
      }
      const refreshedVariants = (Array.isArray(details.product.variants) ? details.product.variants : []).slice(0, 100).map(item => {
        const label = String(item.variantNameEn || item.variantKey || item.variantSku || item.vid || '').trim();
        const attributes = {};
        if (item.variantKey && typeof item.variantKey === 'object' && !Array.isArray(item.variantKey)) Object.assign(attributes, item.variantKey);
        if (!Object.keys(attributes).length) label.split(/[;,|/]+/).forEach(part => {
          const match = part.match(/^\\s*([^:=]+)\\s*[:=]\\s*(.+)\\s*$/);
          if (match) attributes[match[1].trim()] = match[2].trim();
        });
        if (!Object.keys(attributes).length && label) attributes.Option = label;
        const variantStock = verifiedInventoryForVariant(live.inventory, item.vid, origin);
        const cost = Number(item.variantSellPrice || details.product.sellPrice);
        return { id: String(item.vid || ''), sku: String(item.variantSku || item.vid || ''), title: label, attributes,
          source_cost: Number.isFinite(cost) && cost > 0 ? cost : null, currency: 'USD', stock: variantStock === null ? 0 : variantStock };
      }).filter(item => item.id && item.attributes && Object.keys(item.attributes).length && Number.isFinite(item.source_cost) && item.source_cost > 0);
      const nextRaw = {
        ...raw,
        source_cost: sourceCost,
        shipping_cost: shippingCost,
        stock,
        variants: refreshedVariants,
        inventory_request_id: live.request_id || null,
        shipping_quote: {
          ...quote,
          origin_country: origin,
          destination_country: destination,
          method: String(quote.method || ''),
          freight_usd: shippingCost,
          delivery_estimate: option ? String(option.logisticAging || option.arrivalTime || '') : String(quote.delivery_estimate || ''),
          request_id: freight ? freight.request_id || null : null
        }
      };
      const snapshot = makeSnapshot(draft, nextRaw, sourceCost, shippingCost, stock);
      snapshot.currency = 'USD';
      return snapshot;
    } catch (error) {
      if (error && Number.isInteger(error.status)) throw error;
      fail(503, 'Could not recheck CJ supplier data before publishing. The draft remains pending; try again when CJ is available.');
    }
  }

  if (draft.supplier === 'aliexpress' && raw.aliexpress_product_id && raw.sku_id && raw.freight_quote) {
    try {
      const client = deps.aliExpressClient || require('./aliexpress/_client').getAliExpressDropshipClient();
      const productId = String(raw.aliexpress_product_id);
      const quote = raw.freight_quote;
      const origin = String(quote.origin_country || 'CN').toUpperCase();
      const destination = String(quote.destination_country || 'NG').toUpperCase();
      const details = await client.getProductDetails({ productId, shipToCountry: destination, targetCurrency: 'USD' });
      const variant = details.variants.find(item => String(item.id) === String(raw.sku_id));
      if (!variant) fail(409, 'AliExpress no longer lists the selected SKU. Reject this draft and search for the product again.');
      if (variant.minimum_order_quantity !== 1) fail(409, 'AliExpress no longer confirms a one-unit minimum for this SKU. This draft cannot be published.');
      const stock = Number(variant.available_stock);
      if (!variant.stock_verified || !Number.isInteger(stock) || stock < 1) {
        fail(409, 'AliExpress does not report verified available stock for this SKU. This draft cannot be published.');
      }
      if (String(details.product.status || '').toLowerCase() !== 'onselling') {
        fail(409, 'AliExpress has not confirmed that this product is currently on sale. This draft cannot be published.');
      }
      const sourceCost = Number(variant.source_cost);
      if (!Number.isFinite(sourceCost) || sourceCost <= 0 || variant.currency !== 'USD') {
        fail(409, 'AliExpress did not return a valid current USD price. This draft cannot be published.');
      }
      const freightOptions = await client.calculateFreight({
        productId,
        quantity: 1,
        originCountry: origin,
        destinationCountry: destination,
        price: sourceCost,
        priceCurrency: variant.currency
      });
      const method = String(quote.service_name || '').trim();
      const freight = freightOptions.find(item => item.service_name === method && item.currency === 'USD');
      if (!freight) fail(409, 'The saved AliExpress shipping service is no longer available. Reject this draft and request a new quote.');
      const refreshedVariants = details.variants.slice(0, 100).filter(item => item && item.id && item.stock_verified &&
        Number(item.minimum_order_quantity) === 1 && Number.isFinite(Number(item.source_cost)) && Number(item.source_cost) > 0)
        .map(item => ({ id: String(item.id), sku: String(item.sku || item.id), title: String(item.title || item.sku || item.id),
          attributes: item.attributes && typeof item.attributes === 'object' ? item.attributes : { Option: String(item.title || item.sku || item.id) },
          source_cost: Number(item.source_cost), currency: String(item.currency || 'USD'),
          stock: Number.isInteger(Number(item.available_stock)) ? Number(item.available_stock) : 0 }));
      const nextRaw = {
        ...raw,
        source_cost: sourceCost,
        shipping_cost: freight.cost,
        stock,
        variants: refreshedVariants,
        freight_quote: {
          ...quote,
          cost: freight.cost,
          currency: freight.currency,
          delivery_estimate: freight.delivery_estimate
        }
      };
      const snapshot = makeSnapshot(draft, nextRaw, sourceCost, freight.cost, stock);
      snapshot.currency = 'USD';
      return snapshot;
    } catch (error) {
      if (error && Number.isInteger(error.status)) throw error;
      fail(503, 'Could not recheck AliExpress supplier data before publishing. The draft remains pending; try again when AliExpress is available.');
    }
  }

  if (draft && draft.supplier === 'other' && raw.source_provider === 'jumia' && raw.source_url) {
    try {
      const live = deps.jumiaProduct
        ? await deps.jumiaProduct(raw.source_url)
        : await require('./jumia/_client').fetchJumiaProduct(raw.source_url);
      if (live.availability_status !== 'in_stock') {
        fail(409, live.availability_status === 'out_of_stock'
          ? 'Jumia currently marks this product as out of stock. The draft remains pending.'
          : 'Jumia did not confirm that this product is currently in stock. The draft remains pending.');
      }
      if (String(live.currency || '').toUpperCase() !== String(draft.currency || '').toUpperCase()) {
        fail(409, 'Jumia changed the product currency. Reject and re-import the listing with the correct exchange rate.');
      }
      if (live.stock_quantity_verified && Number(live.stock) < 1) {
        fail(409, 'Jumia reports zero available units. The draft remains pending.');
      }
      const sourceCost = Number(live.price);
      if (!Number.isFinite(sourceCost) || sourceCost <= 0) fail(409, 'Jumia did not return a valid current product price.');
      const stock = Number.isInteger(live.stock) && live.stock > 0 ? live.stock : 1;
      const nextRaw = {
        ...raw,
        source_title: live.title,
        availability_status: live.availability_status,
        stock_quantity_verified: Boolean(live.stock_quantity_verified),
        stock_estimated: !live.stock_quantity_verified,
        images: Array.isArray(live.images) ? live.images.slice(0, 12) : [],
        variants: Array.isArray(live.variants) ? live.variants.slice(0, 100) : [],
        specifications: Array.isArray(live.specifications) ? live.specifications.slice(0, 40) : [],
        stock,
        rechecked_at: new Date().toISOString()
      };
      return makeSnapshot(draft, nextRaw, sourceCost, Number(draft.shipping_cost || 0), stock);
    } catch (error) {
      if (error && Number.isInteger(error.status)) throw error;
      fail(503, 'Could not recheck the Jumia listing before publishing. The draft remains pending; try again when Jumia is available.');
    }
  }

  return null;
}

module.exports = { revalidateSupplierDraft, snapshotChanged, makeSnapshot };
