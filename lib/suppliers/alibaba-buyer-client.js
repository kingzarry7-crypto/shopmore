'use strict';

const { API_URL, timestampGMT8, signAliExpressParams } = require('./aliexpress-client');

const SUPPLIER_LIST_METHOD = 'alibaba.procurement.mysupplier.list';
const SUPPLIER_ITEMS_METHOD = 'alibaba.procurement.supplier.items.get';

function asArray(value, nestedKey) {
  if (Array.isArray(value)) return value;
  if (!value || typeof value !== 'object') return [];
  if (nestedKey && value[nestedKey] !== undefined) return asArray(value[nestedKey]);
  return Object.values(value).find(Array.isArray) || [];
}

function unwrapResult(payload, wrapperKey, label) {
  const wrapper = payload && payload[wrapperKey];
  if (!wrapper) {
    const error = payload && payload.error_response;
    throw new Error(String(error && (error.sub_msg || error.msg) || 'Alibaba returned an invalid ' + label + ' response.').slice(0, 180));
  }
  const result = wrapper.result || {};
  if (result.success === false || (String(result.error_code || '') !== '' && String(result.error_code) !== '0')) {
    throw new Error(String(result.error_msg || 'Alibaba ' + label + ' request failed.').replace(/[\r\n]+/g, ' ').slice(0, 180));
  }
  return result;
}

function normalizeSupplierIds(value) {
  const items = asArray(value, 'string');
  return items.map(item => String(item || '').trim().replace(/^\[+|\]+$/g, '').trim())
    .filter(item => item && item.length <= 512 && !/[\r\n]/.test(item));
}

function safeProductUrl(value) {
  let text = String(value || '').trim();
  if (!text) return '';
  if (/^www\./i.test(text)) text = 'https://' + text;
  try {
    const url = new URL(text);
    if (url.protocol !== 'https:' || url.username || url.password) return '';
    return url.toString();
  } catch {
    return '';
  }
}

function normalizePriorSupplierProducts(payload) {
  const result = unwrapResult(payload, 'alibaba_procurement_supplier_items_get_response', 'supplier product history');
  const container = result.product_list || result.productList || {};
  const items = asArray(container, 'product_detail_dto');
  return {
    products: items.map(item => ({
      id: String(item.id || item.product_id || ''),
      title: String(item.subject || item.title || '').trim().slice(0, 180),
      description: String(item.description || '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 1200),
      category: String(item.category || ''),
      price_range: String(item.price_range || ''),
      price_unit: String(item.price_unit || ''),
      product_url: safeProductUrl(item.product_detail_url || item.detail_url),
      publish_time: String(item.publish_time || ''),
      import_ready: false,
      reason_not_importable: 'Alibaba history API does not confirm current stock, an exact current quote or freight.'
    })).filter(item => item.id && item.title),
    current_page: Number(result.curr_page) || 0,
    page_size: Number(result.page_size) || items.length,
    total_order_count: Number(result.total_order_count) || 0,
    error_code: String(result.error_code || '0')
  };
}

function createAlibabaBuyerClient({ appKey, appSecret, sessionKey, fetchImpl = globalThis.fetch, now = () => new Date() } = {}) {
  const key = String(appKey || '').trim();
  const secret = String(appSecret || '');
  const session = String(sessionKey || '').trim();
  if (!key || !secret) throw new Error('Alibaba app credentials are not configured.');
  if (!session) throw new Error('Alibaba buyer authorization is required. Configure ALIBABA_SESSION_KEY as a private backend secret.');
  if (typeof fetchImpl !== 'function') throw new Error('A fetch implementation is required.');

  async function call(method, apiParams) {
    const params = {
      app_key: key,
      format: 'json',
      method,
      session,
      sign_method: 'hmac',
      timestamp: timestampGMT8(now()),
      v: '2.0',
      ...apiParams
    };
    params.sign = signAliExpressParams(params, secret);
    let response;
    try {
      response = await fetchImpl(API_URL, {
        method: 'POST',
        headers: { Accept: 'application/json', 'Content-Type': 'application/x-www-form-urlencoded;charset=utf-8' },
        body: new URLSearchParams(params).toString(),
        signal: typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function'
          ? AbortSignal.timeout(15000) : undefined
      });
    } catch {
      throw new Error('Could not reach the Alibaba buyer API. Check the backend network and try again.');
    }
    let payload;
    try { payload = await response.json(); }
    catch { throw new Error('Alibaba returned an unreadable API response.'); }
    if (!response.ok) throw new Error('Alibaba API request failed (HTTP ' + response.status + ').');
    if (payload && payload.error_response) {
      const error = payload.error_response;
      throw new Error(String(error.sub_msg || error.msg || 'Alibaba API request failed.').replace(/[\r\n]+/g, ' ').slice(0, 180));
    }
    return payload;
  }

  async function listPreviouslyOrderedSuppliers({ page = 0, pageSize = 10 } = {}) {
    const currentPage = Number(page), size = Number(pageSize);
    if (!Number.isInteger(currentPage) || currentPage < 0 || currentPage > 1000) throw new Error('Alibaba supplier page must be from 0 to 1,000.');
    if (!Number.isInteger(size) || size < 1 || size > 50) throw new Error('Alibaba supplier page size must be from 1 to 50.');
    const payload = await call(SUPPLIER_LIST_METHOD, {
      current_page: String(currentPage),
      page_size: String(size),
      type: 'order'
    });
    const result = unwrapResult(payload, 'alibaba_procurement_mysupplier_list_response', 'previous supplier list');
    return {
      supplier_ids: normalizeSupplierIds(result.supplier_id_enc_list),
      current_page: Number(result.curr_page) || currentPage,
      page_size: Number(result.page_size) || size,
      total_items: Number(result.total_item) || 0
    };
  }

  async function getPreviouslyOrderedProducts({
    sellerAccountId,
    pageIndex = 0,
    pageSize = 10,
    dateStart = 0,
    dateEnd = Date.now()
  } = {}) {
    const sellerId = String(sellerAccountId || '').trim();
    const page = Number(pageIndex), size = Number(pageSize), start = Number(dateStart), end = Number(dateEnd);
    if (!sellerId || sellerId.length > 512 || /[\r\n]/.test(sellerId)) throw new Error('Choose a valid Alibaba supplier from your prior supplier list.');
    if (!Number.isInteger(page) || page < 0 || page > 10000) throw new Error('Alibaba product page must be from 0 to 10,000.');
    if (!Number.isInteger(size) || size < 1 || size > 50) throw new Error('Alibaba product page size must be from 1 to 50.');
    if (!Number.isFinite(start) || start < 0 || !Number.isFinite(end) || end < start) throw new Error('Alibaba order-history date range is invalid.');
    const query = {
      date_end: end,
      date_start: start,
      page_index: page,
      page_size: size,
      seller_account_id: sellerId,
      type: 'order'
    };
    const payload = await call(SUPPLIER_ITEMS_METHOD, {
      product_list_query: JSON.stringify(query)
    });
    return normalizePriorSupplierProducts(payload);
  }

  return { listPreviouslyOrderedSuppliers, getPreviouslyOrderedProducts };
}

module.exports = {
  SUPPLIER_LIST_METHOD,
  SUPPLIER_ITEMS_METHOD,
  normalizeSupplierIds,
  normalizePriorSupplierProducts,
  createAlibabaBuyerClient
};
