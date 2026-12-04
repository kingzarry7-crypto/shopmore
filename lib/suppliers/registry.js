'use strict';

const { mapShopMoreCategory } = require('./shopmore-categories');

const PROVIDERS = Object.freeze({
  aliexpress: {
    id: 'aliexpress',
    name: 'AliExpress',
    aliases: {
      id: ['product_id', 'productId', 'item_id', 'itemId'],
      title: ['title', 'product_title', 'productName', 'subject'],
      description: ['description', 'product_description', 'productDesc', 'detail'],
      category: ['category', 'category_name', 'first_level_category_name', 'categoryName'],
      brand: ['brand', 'brand_name', 'brandName'],
      image_url: ['image_url', 'product_main_image_url', 'productImage', 'image'],
      source_url: ['source_url', 'product_detail_url', 'productUrl', 'url'],
      source_cost: ['source_cost', 'target_sale_price', 'salePrice', 'price'],
      shipping_cost: ['shipping_cost', 'shippingCost', 'freight'],
      stock: ['stock', 'available_stock', 'availableStock', 'inventory'],
      currency: ['currency', 'target_currency', 'currencyCode']
    }
  },
  cjdropshipping: {
    id: 'cjdropshipping',
    name: 'CJdropshipping',
    aliases: {
      id: ['product_id', 'productId', 'pid'],
      title: ['title', 'product_title', 'productName', 'productNameEn', 'name', 'nameEn'],
      description: ['description', 'productDescription', 'productDesc'],
      category: ['category', 'categoryName', 'threeCategoryName'],
      brand: ['brand', 'brandName'],
      image_url: ['image_url', 'productImage', 'bigImage', 'image'],
      source_url: ['source_url', 'productUrl', 'url'],
      source_cost: ['source_cost', 'nowPrice', 'discountPrice', 'variantSellPrice', 'sellPrice', 'price'],
      shipping_cost: ['shipping_cost', 'shippingCost', 'freight'],
      stock: ['stock', 'inventory', 'availableStock', 'totalVerifiedInventory', 'warehouseInventoryNum'],
      currency: ['currency', 'currencyCode']
    }
  },
  alibaba: {
    id: 'alibaba',
    name: 'Alibaba',
    aliases: {
      id: ['product_id', 'productId', 'offerId', 'id'],
      title: ['title', 'subject', 'productName'],
      description: ['description', 'productDescription', 'detail'],
      category: ['category', 'categoryName', 'category_name'],
      brand: ['brand', 'brandName', 'manufacturer'],
      image_url: ['image_url', 'image', 'mainImage', 'productImage'],
      source_url: ['source_url', 'productUrl', 'detailUrl', 'url'],
      source_cost: ['source_cost', 'minPrice', 'price', 'productPrice'],
      shipping_cost: ['shipping_cost', 'shippingCost', 'freight'],
      stock: ['stock', 'availableQuantity', 'inventory'],
      currency: ['currency', 'currencyCode', 'tradeCurrency']
    }
  }
});

function firstValue(record, keys) {
  for (const key of keys) {
    const value = record && record[key];
    if (value !== undefined && value !== null && String(value).trim() !== '') return value;
  }
  return '';
}

function safeUrl(value, field) {
  if (!value) return '';
  let parsed;
  try { parsed = new URL(String(value).trim()); }
  catch { throw new Error(field + ' must be a valid HTTPS URL.'); }
  if (parsed.protocol !== 'https:' || parsed.username || parsed.password) {
    throw new Error(field + ' must be a valid HTTPS URL without embedded credentials.');
  }
  return parsed.toString();
}

function finiteAmount(value, field, fallback = 0) {
  if (value === '' || value === null || value === undefined) return fallback;
  let text = String(value).trim().replace(/,/g, '');
  text = text.replace(/^(?:USD|NGN|EUR|GBP|CNY|USDT)\s*/i, '');
  text = text.replace(/^[$₦€£¥]\s*/, '');
  text = text.replace(/\s*(?:USD|NGN|EUR|GBP|CNY|USDT)$/i, '');
  text = text.replace(/[$₦€£¥]/g, '').trim();
  // Reject ranges and arbitrary text instead of silently treating them as a price.
  if (!/^(?:\d+(?:\.\d+)?|\.\d+)$/.test(text)) {
    throw new Error(field + ' must be a single numeric amount, not a range.');
  }
  const amount = Number(text);
  if (!Number.isFinite(amount) || amount < 0 || amount > 1000000000) {
    throw new Error(field + ' must be a non-negative number.');
  }
  return Math.round(amount * 100) / 100;
}
function normalizeSupplierProduct(providerId, record, options = {}) {
  const provider = PROVIDERS[providerId];
  if (!provider) throw new Error('Unsupported supplier adapter.');
  if (!record || typeof record !== 'object' || Array.isArray(record)) {
    throw new Error('Supplier product must be an object.');
  }
  const get = key => firstValue(record, provider.aliases[key] || []);
  const title = String(get('title') || '').trim().slice(0, 150);
  if (!title) throw new Error(provider.name + ' product is missing its title.');
  const description = String(get('description') || title).trim().slice(0, 1500);
  const sourceCategory = String(get('category') || options.defaultCategory || '').trim().slice(0, 120);
  const category = mapShopMoreCategory(sourceCategory, title, description);
  const sourceCost = finiteAmount(get('source_cost'), 'Supplier price');
  if (sourceCost <= 0) throw new Error(provider.name + ' product must include a price greater than zero.');
  const shippingCost = finiteAmount(get('shipping_cost'), 'Shipping cost');
  const stockValue = get('stock');
  const stock = stockValue === '' ? 0 : Number(stockValue);
  if (!Number.isInteger(stock) || stock < 0 || stock > 1000000) {
    throw new Error('Supplier stock must be a whole number from 0 to 1,000,000.');
  }
  const currency = String(get('currency') || options.currency || 'USD').trim().toUpperCase();
  if (!/^[A-Z]{3}$/.test(currency)) throw new Error('Supplier currency must be a three-letter ISO code.');
  const exchangeRate = Number(options.exchangeRate == null ? 1 : options.exchangeRate);
  if (!Number.isFinite(exchangeRate) || exchangeRate <= 0 || exchangeRate > 100000000) {
    throw new Error('A valid currency-to-NGN exchange rate is required.');
  }
  const landedCost = Math.round((sourceCost + shippingCost) * exchangeRate * 100) / 100;
  const suggestedPrice = Math.ceil(landedCost * 1.5);
  // product_import_drafts uses numeric(14,2) for costs and suggested_price.
  const databaseAmountLimit = 999999999999.99;
  if (!Number.isFinite(landedCost) || landedCost > databaseAmountLimit ||
      !Number.isFinite(suggestedPrice) || suggestedPrice > databaseAmountLimit) {
    throw new Error('Calculated NGN price exceeds the supported database amount range.');
  }
  if (suggestedPrice <= 0) throw new Error('Calculated ShopMore price must be greater than zero.');
  return {
    supplier: providerId,
    supplier_product_id: String(get('id') || '').trim().slice(0, 180) || null,
    source_url: safeUrl(get('source_url'), 'Supplier product URL'),
    title,
    description,
    category,
    brand: String(get('brand') || '').trim().slice(0, 80),
    image_url: safeUrl(get('image_url'), 'Product image URL'),
    source_cost: sourceCost,
    shipping_cost: shippingCost,
    source_stock: stock,
    currency,
    exchange_rate: exchangeRate,
    landed_cost: landedCost,
    markup_percent: 50,
    suggested_price: suggestedPrice,
    raw_data: record
  };
}

module.exports = { PROVIDERS, normalizeSupplierProduct };
