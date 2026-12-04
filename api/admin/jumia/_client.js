'use strict';

const { validateJumiaProductUrl, parseJumiaProductHtml } = require('../../../lib/suppliers/jumia-parser');

function rootHost(host) {
  return String(host || '').toLowerCase().replace(/^www\./, '');
}

async function fetchJumiaProduct(value, fetchImpl = global.fetch) {
  let current = validateJumiaProductUrl(value);
  const originalHost = rootHost(new URL(current).hostname);
  for (let redirects = 0; redirects <= 2; redirects++) {
    let response;
    try {
      response = await fetchImpl(current, {
        method: 'GET',
        redirect: 'manual',
        headers: {
          Accept: 'text/html,application/xhtml+xml',
          'Accept-Language': 'en-NG,en;q=0.9',
          'User-Agent': 'ShopMoreProductImporter/1.0 (+https://shopmore.best)'
        },
        signal: typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function'
          ? AbortSignal.timeout(15000) : undefined
      });
    } catch {
      throw new Error('ShopMore could not reach this Jumia product page. Check the link and try again.');
    }
    if (response.status >= 300 && response.status < 400) {
      const location = response.headers && response.headers.get('location');
      if (!location || redirects === 2) throw new Error('Jumia redirected this product link too many times.');
      current = validateJumiaProductUrl(new URL(location, current).toString());
      if (rootHost(new URL(current).hostname) !== originalHost) {
        throw new Error('Jumia redirected the product link to a different country website. Open that country link directly.');
      }
      continue;
    }
    if (!response.ok) {
      if (response.status === 403 || response.status === 429) {
        throw new Error('Jumia did not allow this product page to be read. No draft was created.');
      }
      throw new Error('Jumia returned an error while loading this product page (HTTP ' + response.status + ').');
    }
    const contentType = String(response.headers && response.headers.get('content-type') || '').toLowerCase();
    if (contentType && !contentType.includes('text/html') && !contentType.includes('application/xhtml+xml')) {
      throw new Error('The supplied Jumia link did not return a product page.');
    }
    const length = Number(response.headers && response.headers.get('content-length') || 0);
    if (length > 2 * 1024 * 1024) throw new Error('This Jumia product page is too large to process.');
    const html = await response.text();
    if (html.length > 2 * 1024 * 1024) throw new Error('This Jumia product page is too large to process.');
    const product = parseJumiaProductHtml(html, current);
    return { ...product, source_url: current };
  }
  throw new Error('Could not follow the Jumia product link.');
}

module.exports = { fetchJumiaProduct, rootHost };
