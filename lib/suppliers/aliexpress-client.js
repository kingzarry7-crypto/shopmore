'use strict';

const crypto = require('node:crypto');

const API_URL = 'https://eco.taobao.com/router/rest';
const API_METHOD = 'aliexpress.affiliate.product.query';
const FIELDS = [
  'product_id',
  'product_title',
  'product_detail_url',
  'product_main_image_url',
  'product_small_image_urls',
  'target_sale_price',
  'target_sale_price_currency',
  'sale_price',
  'sale_price_currency',
  'first_level_category_name',
  'second_level_category_name',
  'lastest_volume',
  'evaluate_rate',
  'ship_to_days'
].join(',');

function timestampGMT8(date = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit',
    hourCycle: 'h23'
  }).formatToParts(date).reduce((result, part) => {
    if (part.type !== 'literal') result[part.type] = part.value;
    return result;
  }, {});
  return parts.year + '-' + parts.month + '-' + parts.day + ' ' +
    parts.hour + ':' + parts.minute + ':' + parts.second;
}

function signAliExpressParams(params, appSecret) {
  const secret = String(appSecret || '');
  if (!secret) throw new Error('AliExpress app secret is required.');
  const canonical = Object.keys(params)
    .filter(key => key !== 'sign' && params[key] !== undefined && params[key] !== null)
    .sort()
    .map(key => key + String(params[key]))
    .join('');
  return crypto.createHmac('md5', secret).update(canonical, 'utf8').digest('hex').toUpperCase();
}

function unwrapProducts(payload) {
  const response = payload && payload.aliexpress_affiliate_product_query_response;
  const result = response && response.resp_result;
  if (!response || !result) {
    const error = payload && payload.error_response;
    const message = String(error && (error.msg || error.sub_msg) || 'AliExpress returned an invalid product-search response.')
      .replace(/[\r\n]+/g, ' ').slice(0, 180);
    throw new Error(message);
  }
  if (String(result.resp_code) !== '200') {
    const message = String(result.resp_msg || 'AliExpress product search failed.').replace(/[\r\n]+/g, ' ').slice(0, 180);
    throw new Error(message);
  }
  const products = result.result && result.result.products && result.result.products.product;
  if (!products) return { products: [], result };
  return { products: Array.isArray(products) ? products : [products], result };
}

function createAliExpressClient({ appKey, appSecret, trackingId, fetchImpl = globalThis.fetch, now = () => new Date() } = {}) {
  const key = String(appKey || '').trim();
  const secret = String(appSecret || '');
  const tracking = String(trackingId || '').trim();
  if (!key || !secret) throw new Error('AliExpress app credentials are not configured.');
  if (typeof fetchImpl !== 'function') throw new Error('A fetch implementation is required.');

  async function searchProducts({ keyword, page = 1, pageSize = 20, shipToCountry = 'NG', minSalePrice, maxSalePrice, sort = 'LAST_VOLUME_DESC' } = {}) {
    const term = String(keyword || '').trim();
    if (term.length < 2 || term.length > 200) throw new Error('Enter an AliExpress search of 2 to 200 characters.');
    const pageNumber = Number(page);
    const size = Number(pageSize);
    if (!Number.isInteger(pageNumber) || pageNumber < 1 || pageNumber > 1000) throw new Error('AliExpress page must be from 1 to 1,000.');
    if (!Number.isInteger(size) || size < 1 || size > 50) throw new Error('AliExpress page size must be from 1 to 50.');
    const destination = String(shipToCountry || 'NG').trim().toUpperCase();
    if (!/^[A-Z]{2}$/.test(destination)) throw new Error('Destination must be a two-letter country code.');
    const allowedSorts = new Set(['SALE_PRICE_ASC', 'SALE_PRICE_DESC', 'LAST_VOLUME_ASC', 'LAST_VOLUME_DESC']);
    if (!allowedSorts.has(sort)) throw new Error('Unsupported AliExpress product sort order.');

    const params = {
      app_key: key,
      format: 'json',
      method: API_METHOD,
      page_no: String(pageNumber),
      page_size: String(size),
      ship_to_country: destination,
      sign_method: 'hmac',
      sort,
      target_currency: 'USD',
      target_language: 'EN',
      timestamp: timestampGMT8(now()),
      v: '2.0',
      fields: FIELDS,
      keywords: term
    };
    if (tracking) params.tracking_id = tracking;
    if (minSalePrice !== undefined && minSalePrice !== null && minSalePrice !== '') {
      const amount = Number(minSalePrice);
      if (!Number.isFinite(amount) || amount < 0) throw new Error('Minimum price must be a non-negative amount.');
      params.min_sale_price = String(amount);
    }
    if (maxSalePrice !== undefined && maxSalePrice !== null && maxSalePrice !== '') {
      const amount = Number(maxSalePrice);
      if (!Number.isFinite(amount) || amount < 0) throw new Error('Maximum price must be a non-negative amount.');
      if (params.min_sale_price && amount < Number(params.min_sale_price)) throw new Error('Maximum price cannot be below minimum price.');
      params.max_sale_price = String(amount);
    }
    params.sign = signAliExpressParams(params, secret);

    let response;
    try {
      response = await fetchImpl(API_URL, {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/x-www-form-urlencoded;charset=utf-8'
        },
        body: new URLSearchParams(params).toString(),
        signal: typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function'
          ? AbortSignal.timeout(15000) : undefined
      });
    } catch {
      throw new Error('Could not reach the AliExpress API. Check the backend network and try again.');
    }
    let payload;
    try { payload = await response.json(); }
    catch { throw new Error('AliExpress returned an unreadable API response.'); }
    if (!response.ok) throw new Error('AliExpress product search failed (HTTP ' + response.status + ').');
    const unwrapped = unwrapProducts(payload);
    const mapped = unwrapped.products.map(product => {
      const price = Number(product.target_sale_price || product.sale_price);
      const currency = String(product.target_sale_price_currency || product.sale_price_currency || 'USD').toUpperCase();
      const url = String(product.product_detail_url || '');
      const image = String(product.product_main_image_url || '');
      const safeProductUrl = (() => { try { const parsed = new URL(url); return parsed.protocol === 'https:' ? parsed.toString() : ''; } catch { return ''; } })();
      const safeImageUrl = (() => { try { const parsed = new URL(image); return parsed.protocol === 'https:' ? parsed.toString() : ''; } catch { return ''; } })();
      if (!product.product_id || !String(product.product_title || '').trim() || !Number.isFinite(price) || price <= 0 || !safeProductUrl) return null;
      return {
        id: String(product.product_id),
        title: String(product.product_title).trim().slice(0, 180),
        product_url: safeProductUrl,
        image_url: safeImageUrl,
        price,
        currency: /^[A-Z]{3}$/.test(currency) ? currency : 'USD',
        category: String(product.first_level_category_name || product.second_level_category_name || '').slice(0, 80),
        popularity: Number(product.lastest_volume) || 0,
        rating: String(product.evaluate_rate || ''),
        delivery_hint: String(product.ship_to_days || ''),
        stock_verified: false,
        shipping_cost_verified: false,
        import_ready: false
      };
    }).filter(Boolean);

    const inner = unwrapped.result.result || {};
    return {
      products: mapped,
      page: Number(inner.current_page_no) || pageNumber,
      page_size: Number(inner.current_record_count) || mapped.length,
      total_records: Number(inner.total_record_count) || mapped.length,
      total_pages: Number(inner.total_page_no) || 1
    };
  }

  return { searchProducts };
}

module.exports = { API_URL, API_METHOD, FIELDS, timestampGMT8, signAliExpressParams, unwrapProducts, createAliExpressClient };
