'use strict';

const { createCjClient } = require('../../../lib/suppliers/cjdropshipping-client');

let cachedKey = '';
let cachedClient = null;

function getCjClient() {
  const apiKey = String(process.env.CJ_API_KEY || '').trim();
  if (!apiKey) throw new Error('CJdropshipping is not connected. Configure CJ_API_KEY as a backend secret.');
  if (!cachedClient || cachedKey !== apiKey) {
    cachedKey = apiKey;
    cachedClient = createCjClient({ apiKey });
  }
  return cachedClient;
}

module.exports = { getCjClient };
