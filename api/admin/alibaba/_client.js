'use strict';

const { createAlibabaBuyerClient } = require('../../../lib/suppliers/alibaba-buyer-client');

let cachedIdentity = '';
let cachedClient = null;

function getAlibabaBuyerClient() {
  const appKey = String(process.env.ALIBABA_APP_KEY || '').trim();
  const appSecret = String(process.env.ALIBABA_APP_SECRET || '');
  const sessionKey = String(process.env.ALIBABA_SESSION_KEY || '').trim();
  if (!appKey || !appSecret) throw new Error('Alibaba app key and secret are not configured as backend secrets.');
  if (!sessionKey) throw new Error('Alibaba buyer authorization is not connected. Configure ALIBABA_SESSION_KEY as a private backend secret.');
  const identity = appKey + '\n' + appSecret + '\n' + sessionKey;
  if (!cachedClient || cachedIdentity !== identity) {
    cachedIdentity = identity;
    cachedClient = createAlibabaBuyerClient({ appKey, appSecret, sessionKey });
  }
  return cachedClient;
}

module.exports = { getAlibabaBuyerClient };
