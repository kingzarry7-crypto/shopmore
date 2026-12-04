'use strict';

const JUMIA_HOSTS = new Set([
  'jumia.com.ng', 'www.jumia.com.ng',
  'jumia.com.gh', 'www.jumia.com.gh',
  'jumia.co.ke', 'www.jumia.co.ke',
  'jumia.com.eg', 'www.jumia.com.eg',
  'jumia.ma', 'www.jumia.ma',
  'jumia.ci', 'www.jumia.ci',
  'jumia.sn', 'www.jumia.sn',
  'jumia.co.ug', 'www.jumia.co.ug'
]);

function validateJumiaProductUrl(value) {
  let url;
  try { url = new URL(String(value || '').trim()); }
  catch { throw new Error('Enter a valid Jumia product link.'); }
  if (url.protocol !== 'https:' || !JUMIA_HOSTS.has(url.hostname.toLowerCase()) ||
      url.username || url.password || url.port) {
    throw new Error('Only secure product links from supported Jumia country websites are accepted.');
  }
  if (!/\.html$/i.test(url.pathname) || url.pathname.length < 8 || url.pathname.length > 600) {
    throw new Error('This does not look like a Jumia product page. Paste the full product link ending in .html.');
  }
  url.hash = '';
  url.search = '';
  return url.toString();
}

function decodeEntities(value) {
  return String(value || '').replace(/&(#x[0-9a-f]+|#\d+|amp|quot|apos|lt|gt|nbsp|pound|euro);/gi, (match, entity) => {
    const key = entity.toLowerCase();
    if (key === 'amp') return '&';
    if (key === 'quot') return '"';
    if (key === 'apos') return "'";
    if (key === 'lt') return '<';
    if (key === 'gt') return '>';
    if (key === 'nbsp') return ' ';
    if (key === 'pound') return '£';
    if (key === 'euro') return '€';
    try {
      const code = key.startsWith('#x') ? parseInt(key.slice(2), 16) : parseInt(key.slice(1), 10);
      return Number.isFinite(code) && code >= 0 && code <= 0x10ffff ? String.fromCodePoint(code) : match;
    } catch { return match; }
  });
}

function plainText(value, max = 1500) {
  return decodeEntities(String(value == null ? '' : value)
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]*>/g, ' ')
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/\s+/g, ' ').trim()).slice(0, max);
}

function metaValue(html, key) {
  const tags = String(html || '').match(/<meta\b[^>]*>/gi) || [];
  for (const tag of tags) {
    const attrs = {};
    tag.replace(/([^\s=/>]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/g, (all, name, a, b, c) => {
      attrs[name.toLowerCase()] = a == null ? (b == null ? c : b) : a;
      return all;
    });
    if (String(attrs.property || attrs.name || '').toLowerCase() === key.toLowerCase()) return decodeEntities(attrs.content || '');
  }
  return '';
}

function parsePrice(value) {
  if (typeof value !== 'string' && typeof value !== 'number') return null;
  let text = String(value).trim().replace(/,/g, '').replace(/\s+/g, '');
  text = text.replace(/^(?:NGN|GHS|KES|EGP|MAD|XOF|UGX|USD|EUR|GBP)/i, '');
  text = text.replace(/[₦$€£]/g, '');
  if (!/^(?:\d+(?:\.\d+)?|\.\d+)$/.test(text)) return null;
  const amount = Number(text);
  return Number.isFinite(amount) && amount > 0 && amount <= 1000000000 ? Math.round(amount * 100) / 100 : null;
}

function nodesOf(value, output = []) {
  if (!value) return output;
  if (Array.isArray(value)) {
    for (const item of value) nodesOf(item, output);
    return output;
  }
  if (typeof value !== 'object') return output;
  const types = Array.isArray(value['@type']) ? value['@type'] : [value['@type']];
  if (types.some(type => ['Product', 'ProductGroup'].includes(String(type)))) output.push(value);
  if (value['@graph']) nodesOf(value['@graph'], output);
  if (value.mainEntity) nodesOf(value.mainEntity, output);
  if (value.itemListElement) nodesOf(value.itemListElement, output);
  return output;
}

function offerList(node) {
  const offers = node && node.offers;
  return Array.isArray(offers) ? offers : offers ? [offers] : [];
}

function availabilityOf(node, offer) {
  const value = String((offer && offer.availability) || (node && node.availability) || '').toLowerCase();
  if (/outofstock|soldout|discontinued/.test(value)) return 'out_of_stock';
  if (/instock|limitedavailability/.test(value)) return 'in_stock';
  if (/preorder|presale/.test(value)) return 'preorder';
  return 'unknown';
}

function availabilityFromMeta(value) {
  const text = String(value || '').toLowerCase().replace(/[^a-z]/g, '');
  if (/outofstock|soldout|discontinued|unavailable/.test(text)) return 'out_of_stock';
  if (/instock|limitedavailability|available/.test(text)) return 'in_stock';
  if (/preorder|presale/.test(text)) return 'preorder';
  return 'unknown';
}

function quantityOf(node, offer) {
  const candidates = [
    node && node.inventoryLevel, offer && offer.inventoryLevel,
    node && node.availableQuantity, offer && offer.availableQuantity
  ];
  for (const value of candidates) {
    const raw = value && typeof value === 'object' ? value.value : value;
    const quantity = Number(raw);
    if (Number.isInteger(quantity) && quantity >= 0 && quantity <= 1000000) return quantity;
  }
  return null;
}

function imageValue(value) {
  if (Array.isArray(value)) return value.flatMap(imageValue);
  const candidate = value && typeof value === 'object' ? (value.url || value.contentUrl) : value;
  if (typeof candidate !== 'string') return [];
  try {
    const url = new URL(candidate.trim());
    const host = url.hostname.toLowerCase();
    const trusted = host === 'jumia.is' || host.endsWith('.jumia.is') ||
      Array.from(JUMIA_HOSTS).some(domain => host === domain || host.endsWith('.' + domain));
    if (url.protocol !== 'https:' || !trusted || url.username || url.password) return [];
    return [url.toString()];
  } catch { return []; }
}

function imageUrlsFromMarkup(markup) {
  const tags = String(markup || '').match(/<img\b[^>]*>/gi) || [];
  const images = [];
  for (const tag of tags) {
    const attrs = {};
    tag.replace(/([^\s=/>]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/g, (all, name, a, b, c) => {
      attrs[name.toLowerCase()] = decodeEntities(a == null ? (b == null ? c : b) : a);
      return all;
    });
    for (const key of ['data-src', 'data-lazy-src', 'data-original', 'src']) {
      if (attrs[key]) images.push(...imageValue(attrs[key]));
    }
    if (attrs.srcset) {
      attrs.srcset.split(',').forEach(candidate => {
        const url = candidate.trim().split(/\s+/)[0];
        if (url) images.push(...imageValue(url));
      });
    }
  }
  return images.filter((value, index, all) => all.indexOf(value) === index).slice(0, 12);
}

function originalPriceOf(node, offer, html, salePrice) {
  const candidates = [];
  const add = value => {
    const amount = parsePrice(value);
    if (amount && amount > Number(salePrice || 0)) candidates.push(amount);
  };
  for (const key of ['originalPrice', 'listPrice', 'regularPrice', 'strikethroughPrice', 'wasPrice', 'priceBeforeDiscount']) {
    add(offer && offer[key]);
    add(node && node[key]);
  }
  const specs = []
    .concat(Array.isArray(offer && offer.priceSpecification) ? offer.priceSpecification : (offer && offer.priceSpecification ? [offer.priceSpecification] : []))
    .concat(Array.isArray(node && node.priceSpecification) ? node.priceSpecification : (node && node.priceSpecification ? [node.priceSpecification] : []));
  specs.forEach(spec => {
    const label = String(spec && (spec.name || spec.priceType || spec.description) || '').toLowerCase();
    if (/original|regular|list|strike|before|msrp|retail/.test(label)) add(spec && (spec.price || spec.minPrice));
  });
  for (const key of [
    'product:original_price:amount',
    'product:regular_price:amount',
    'og:price:original_amount'
  ]) add(metaValue(html, key));
  const raw = String(html || '');
  const dataPrice = raw.match(/\bdata-(?:old|original|regular)-price\s*=\s*["']([^"']+)["']/i);
  if (dataPrice) add(dataPrice[1]);
  return candidates.length ? Math.max(...candidates) : null;
}

function attributesOf(variant, parentName) {
  const attributes = {};
  for (const key of ['color', 'size', 'material', 'pattern', 'style']) {
    const value = variant && variant[key];
    if (typeof value === 'string' || typeof value === 'number') {
      const text = plainText(value, 100);
      if (text) attributes[key[0].toUpperCase() + key.slice(1)] = text;
    }
  }
  const properties = Array.isArray(variant && variant.additionalProperty) ? variant.additionalProperty : [];
  for (const property of properties) {
    const name = plainText(property && (property.name || property.propertyID), 50);
    const value = plainText(property && (property.value || property.valueReference), 100);
    if (name && value && Object.keys(attributes).length < 12) attributes[name] = value;
  }
  const name = plainText(variant && variant.name, 120);
  if (!Object.keys(attributes).length && name && name !== parentName) attributes.Variant = name;
  return attributes;
}

function variantRows(product, parentName, fallbackCurrency, parentAvailability) {
  const raw = product && (product.hasVariant || product.variants);
  const source = Array.isArray(raw) ? raw : raw ? [raw] : [];
  return source.slice(0, 100).map(variant => {
    const offers = offerList(variant);
    const offer = offers[0] || {};
    const price = parsePrice(offer.price != null ? offer.price : offer.lowPrice);
    const originalSourceCost = originalPriceOf(variant, offer, '', price);
    const currency = String(offer.priceCurrency || variant.priceCurrency || fallbackCurrency || '').toUpperCase();
    const availability = availabilityOf(variant, offer);
    const quantity = quantityOf(variant, offer);
    const attributes = attributesOf(variant, parentName);
    if (!price || !/^[A-Z]{3}$/.test(currency) || !Object.keys(attributes).length) return null;
    return {
      sku: plainText(variant.sku || variant.productID || '', 100),
      name: plainText(variant.name || '', 120),
      attributes,
      source_cost: price,
      original_source_cost: originalSourceCost,
      currency,
      stock: quantity == null ? (availability === 'in_stock' ? 1 : 0) : quantity,
      stock_quantity_verified: quantity != null,
      availability_status: availability === 'unknown' ? parentAvailability : availability
    };
  }).filter(Boolean);
}

function parseJumiaProductHtml(html, sourceUrl) {
  const source = String(html || '');
  if (!source || source.length > 2 * 1024 * 1024) throw new Error('The Jumia product page is empty or too large to process.');
  let structured = [];
  const scripts = source.match(/<script\b[^>]*type\s*=\s*["']application\/ld\+json["'][^>]*>[\s\S]*?<\/script>/gi) || [];
  for (const script of scripts) {
    const body = script.replace(/^<script\b[^>]*>/i, '').replace(/<\/script>$/i, '').trim();
    try { structured = structured.concat(nodesOf(JSON.parse(decodeEntities(body)))); } catch {}
  }
  const product = structured.find(item => {
    const types = Array.isArray(item['@type']) ? item['@type'] : [item['@type']];
    return types.includes('ProductGroup') && (item.hasVariant || item.offers);
  }) || structured.find(item => {
    const types = Array.isArray(item['@type']) ? item['@type'] : [item['@type']];
    return types.includes('Product') && item.offers;
  }) || structured[0] || {};
  const offers = offerList(product);
  const offer = offers[0] || {};
  const title = plainText(product.name || metaValue(source, 'og:title') || metaValue(source, 'twitter:title') ||
    (source.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i) || [])[1], 150);
  const descriptionMarkup = String(product.description || metaValue(source, 'og:description') || metaValue(source, 'description') || title);
  const description = plainText(descriptionMarkup, 1500);
  let availability = availabilityOf(product, offer);
  if (availability === 'unknown') {
    availability = availabilityFromMeta(metaValue(source, 'product:availability') || metaValue(source, 'og:availability'));
  }
  const groupVariants = variantRows(product, title, offer.priceCurrency || '', availability);
  if (availability === 'unknown' && groupVariants.some(item => item.availability_status === 'in_stock')) availability = 'in_stock';
  else if (availability === 'unknown' && groupVariants.length && groupVariants.every(item => item.availability_status === 'out_of_stock')) availability = 'out_of_stock';
  let price = parsePrice(offer.price != null ? offer.price : offer.lowPrice);
  let currency = String(offer.priceCurrency || product.priceCurrency || '').toUpperCase();
  if (!price && groupVariants.length) {
    const matching = groupVariants.filter(item => item.currency === groupVariants[0].currency);
    if (matching.length) {
      price = Math.min(...matching.map(item => item.source_cost));
      currency = matching[0].currency;
    }
  }
  if (!price) price = parsePrice(metaValue(source, 'product:price:amount') || metaValue(source, 'og:price:amount'));
  const originalSourcePrice = originalPriceOf(product, offer, source, price);
  if (!currency) currency = String(metaValue(source, 'product:price:currency') || metaValue(source, 'og:price:currency') || '').toUpperCase();
  if (!title) throw new Error('Jumia did not expose a product title on this page.');
  if (!price || !/^[A-Z]{3}$/.test(currency)) {
    throw new Error('Jumia did not expose one clear product price and currency. This link was not imported.');
  }
  const exactStock = quantityOf(product, offer);
  const exactVariantStock = groupVariants.length && groupVariants.every(item => item.stock_quantity_verified);
  const stock = exactStock == null
    ? (groupVariants.length ? groupVariants.reduce((sum, item) => sum + item.stock, 0) : (availability === 'in_stock' ? 1 : 0))
    : exactStock;
  const images = imageValue(product.image).concat(
    imageUrlsFromMarkup(descriptionMarkup),
    imageValue(metaValue(source, 'og:image')),
    imageValue(metaValue(source, 'twitter:image'))
  ).filter((value, index, all) => all.indexOf(value) === index).slice(0, 12);
  const sourceCategory = plainText(product.category || metaValue(source, 'product:category') || '', 120);
  const category = require('./shopmore-categories').mapShopMoreCategory(sourceCategory, title, description);
  const brandValue = product.brand && typeof product.brand === 'object' ? product.brand.name : product.brand;
  const specs = (Array.isArray(product.additionalProperty) ? product.additionalProperty : []).slice(0, 40)
    .map(item => ({ name: plainText(item && item.name, 80), value: plainText(item && (item.value || item.valueReference), 160) }))
    .filter(item => item.name && item.value);
  let productId = plainText(product.productID || product.sku || product.mpn || '', 150);
  if (!productId && sourceUrl) {
    try { productId = new URL(sourceUrl).pathname.split('/').pop().replace(/\.html$/i, '').slice(-100); } catch {}
  }
  return {
    product_id: productId, title, description, category,
    brand: plainText(brandValue || '', 80),
    price, original_price: originalSourcePrice, currency, stock,
    stock_quantity_verified: exactStock != null || Boolean(exactVariantStock),
    availability_status: availability,
    images, variants: groupVariants, specifications: specs
  };
}

module.exports = {
  JUMIA_HOSTS, validateJumiaProductUrl, parseJumiaProductHtml,
  parsePrice, plainText, availabilityOf, availabilityFromMeta, quantityOf,
  imageUrlsFromMarkup, originalPriceOf
};
