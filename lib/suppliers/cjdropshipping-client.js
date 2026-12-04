'use strict';

const API_BASE = 'https://developers.cjdropshipping.com/api2.0/v1';

function checkedPayload(payload, response, label) {
  if (!response.ok) throw new Error('CJdropshipping ' + label + ' failed (HTTP ' + response.status + ').');
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw new Error('CJdropshipping returned an invalid ' + label + ' response.');
  }
  if (payload.success === false || payload.result === false) {
    const code = payload.code == null ? 'unknown' : String(payload.code).slice(0, 24);
    const message = String(payload.message || 'request rejected').replace(/[\r\n]+/g, ' ').slice(0, 120);
    throw new Error('CJdropshipping ' + label + ' rejected the request (' + code + '): ' + message);
  }
  if (payload.success !== true && payload.result !== true) {
    throw new Error('CJdropshipping returned an unrecognized ' + label + ' response.');
  }
  return payload;
}

function verifiedInventoryForVariant(inventoryData, variantId, countryCode) {
  const id = String(variantId || '');
  const country = String(countryCode || '').trim().toUpperCase();
  if (!id || !/^[A-Z]{2}$/.test(country)) return null;
  const variants = inventoryData && Array.isArray(inventoryData.variantInventories)
    ? inventoryData.variantInventories : [];
  const variant = variants.find(item => String(item.vid || '') === id);
  const entries = variant && Array.isArray(variant.inventory) ? variant.inventory : [];
  const matching = entries.filter(item =>
    String(item.countryCode || '').trim().toUpperCase() === country &&
    Number(item.verifiedWarehouse) === 1
  );
  if (!matching.length) return null;
  let total = 0;
  for (const item of matching) {
    let quantity;
    if (item.cjInventory !== undefined && item.cjInventory !== null) {
      quantity = Number(item.cjInventory);
    } else if (Array.isArray(item.stock)) {
      quantity = item.stock.reduce((sum, warehouse) => sum + Number(warehouse.inventory || 0), 0);
    } else if (Number(item.totalInventory) === 0) {
      quantity = 0;
    } else {
      return null;
    }
    if (!Number.isSafeInteger(quantity) || quantity < 0) return null;
    total += quantity;
    if (!Number.isSafeInteger(total)) return null;
  }
  return total;
}

function createCjClient({ apiKey, fetchImpl = globalThis.fetch, now = () => Date.now(), timeoutMs = 15000 } = {}) {
  const secret = String(apiKey || '').trim();
  if (typeof fetchImpl !== 'function') throw new Error('A fetch implementation is required.');
  let cachedToken = null;
  let tokenPromise = null;

  async function call(path, { method = 'GET', query, body, accessToken } = {}) {
    const url = new URL(API_BASE + path);
    if (query) {
      for (const [key, value] of Object.entries(query)) {
        if (value === undefined || value === null || value === '') continue;
        if (Array.isArray(value)) value.forEach(item => url.searchParams.append(key, String(item)));
        else url.searchParams.set(key, String(value));
      }
    }
    const headers = { Accept: 'application/json' };
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    if (accessToken) headers['CJ-Access-Token'] = accessToken;
    let response;
    try {
      response = await fetchImpl(url.toString(), {
        method,
        headers,
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        signal: typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function'
          ? AbortSignal.timeout(timeoutMs) : undefined
      });
    } catch {
      throw new Error('Could not reach the CJdropshipping API. Check the backend network and try again.');
    }
    let payload;
    try { payload = await response.json(); }
    catch { throw new Error('CJdropshipping returned an unreadable API response.'); }
    return checkedPayload(payload, response, path.split('/').pop());
  }

  function expiryFrom(payload) {
    const value = Date.parse(payload && payload.data && payload.data.accessTokenExpiryDate || '');
    // CJ returns an expiry timestamp. Use a short fallback only if that field is absent.
    return Number.isFinite(value) ? value - 60000 : now() + 60 * 60 * 1000;
  }

  async function getAccessToken() {
    if (!secret) throw new Error('CJdropshipping is not connected. Configure CJ_API_KEY as a backend secret.');
    if (cachedToken && cachedToken.expiresAt > now()) return cachedToken.value;
    if (tokenPromise) return tokenPromise;
    tokenPromise = (async () => {
      let payload;
      if (cachedToken && cachedToken.refreshToken) {
        try {
          payload = await call('/authentication/refreshAccessToken', {
            method: 'POST',
            body: { refreshToken: cachedToken.refreshToken }
          });
        } catch {
          payload = null;
        }
      }
      if (!payload) {
        payload = await call('/authentication/getAccessToken', {
          method: 'POST',
          body: { apiKey: secret }
        });
      }
      const data = payload.data || {};
      if (!data.accessToken) throw new Error('CJdropshipping authentication did not return an access token.');
      cachedToken = {
        value: String(data.accessToken),
        refreshToken: data.refreshToken ? String(data.refreshToken) : null,
        expiresAt: expiryFrom(payload)
      };
      return cachedToken.value;
    })();
    try { return await tokenPromise; }
    finally { tokenPromise = null; }
  }

  async function authenticatedCall(path, options = {}) {
    const token = await getAccessToken();
    return call(path, { ...options, accessToken: token });
  }

  async function searchProducts({ keyword, page = 1, size = 10, countryCode } = {}) {
    const term = String(keyword || '').trim();
    const pageNumber = Number(page), pageSize = Number(size);
    if (term.length < 2 || term.length > 200) throw new Error('Enter a product search of 2 to 200 characters.');
    if (!Number.isInteger(pageNumber) || pageNumber < 1 || pageNumber > 1000) throw new Error('Invalid CJ product page.');
    if (!Number.isInteger(pageSize) || pageSize < 1 || pageSize > 100) throw new Error('CJ product page size must be from 1 to 100.');
    const country = countryCode == null || countryCode === '' ? '' : String(countryCode).trim().toUpperCase();
    if (country && !/^[A-Z]{2}$/.test(country)) throw new Error('Stock country must be a two-letter country code.');
    const payload = await authenticatedCall('/product/listV2', {
      query: {
        page: pageNumber,
        size: pageSize,
        keyWord: term,
        countryCode: country || undefined,
        // CJ's verifiedWarehouse=1 filter excludes factory/unverified stock at source.
        // Keep this fixed for normal catalogue search; freight/import recheck live stock.
        verifiedWarehouse: 1,
        features: ['enable_description', 'enable_category']
      }
    });
    const content = payload.data && Array.isArray(payload.data.content) ? payload.data.content : [];
    const products = content.flatMap(group => group && Array.isArray(group.productList) ? group.productList : []);
    return {
      products,
      page: Number(payload.data && payload.data.pageNumber) || pageNumber,
      page_size: Number(payload.data && payload.data.pageSize) || pageSize,
      total_records: Number(payload.data && payload.data.totalRecords) || products.length,
      request_id: payload.requestId || null
    };
  }

  async function getProductDetails({ productId, countryCode } = {}) {
    const id = String(productId || '').trim();
    if (!id || id.length > 200) throw new Error('A valid CJ product ID is required.');
    const country = countryCode == null || countryCode === '' ? '' : String(countryCode).trim().toUpperCase();
    if (country && !/^[A-Z]{2}$/.test(country)) throw new Error('Stock country must be a two-letter country code.');
    const payload = await authenticatedCall('/product/query', {
      query: { pid: id, countryCode: country || undefined }
    });
    if (!payload.data || typeof payload.data !== 'object' || Array.isArray(payload.data)) {
      throw new Error('CJdropshipping did not return product details.');
    }
    return { product: payload.data, request_id: payload.requestId || null };
  }

  async function getInventoryByProductId({ productId } = {}) {
    const id = String(productId || '').trim();
    if (!id || id.length > 40) throw new Error('A valid CJ product ID is required for the live inventory check.');
    const payload = await authenticatedCall('/product/stock/getInventoryByPid', {
      query: { pid: id }
    });
    if (!payload.data || typeof payload.data !== 'object' || Array.isArray(payload.data)) {
      throw new Error('CJdropshipping did not return real-time product inventory.');
    }
    return { inventory: payload.data, request_id: payload.requestId || null };
  }

  async function calculateFreight({ startCountryCode, endCountryCode, variantId, quantity = 1, zip } = {}) {
    const origin = String(startCountryCode || '').trim().toUpperCase();
    const destination = String(endCountryCode || '').trim().toUpperCase();
    const vid = String(variantId || '').trim();
    const count = Number(quantity);
    if (!/^[A-Z]{2}$/.test(origin) || !/^[A-Z]{2}$/.test(destination)) {
      throw new Error('Shipping origin and destination must be two-letter country codes.');
    }
    if (!vid || vid.length > 200) throw new Error('A valid CJ variant ID is required for shipping calculation.');
    if (!Number.isInteger(count) || count < 1 || count > 99) throw new Error('Shipping quote quantity must be from 1 to 99.');
    const payload = await authenticatedCall('/logistic/freightCalculate', {
      method: 'POST',
      body: {
        startCountryCode: origin,
        endCountryCode: destination,
        ...(zip ? { zip: String(zip).trim().slice(0, 32) } : {}),
        products: [{ quantity: count, vid }]
      }
    });
    return {
      options: Array.isArray(payload.data) ? payload.data : [],
      request_id: payload.requestId || null
    };
  }

  return { searchProducts, getProductDetails, getInventoryByProductId, calculateFreight };
}

module.exports = { API_BASE, verifiedInventoryForVariant, createCjClient };
