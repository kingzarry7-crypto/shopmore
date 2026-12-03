'use strict';
const {createAliExpressDropshipClient}=require('../../../lib/suppliers/aliexpress-dropship-client');
let cachedIdentity='',cachedClient=null;
function getAliExpressDropshipClient(){
 const appKey=String(process.env.ALIEXPRESS_APP_KEY||'').trim(),appSecret=String(process.env.ALIEXPRESS_APP_SECRET||''),sessionKey=String(process.env.ALIEXPRESS_SESSION_KEY||'').trim();
 if(!appKey||!appSecret)throw new Error('AliExpress app key and secret are not configured as backend secrets.');
 if(!sessionKey)throw new Error('AliExpress dropshipper authorization is not connected. Configure ALIEXPRESS_SESSION_KEY as a private backend secret.');
 const identity=appKey+'\n'+appSecret+'\n'+sessionKey;
 if(!cachedClient||cachedIdentity!==identity){cachedIdentity=identity;cachedClient=createAliExpressDropshipClient({appKey,appSecret,sessionKey})}
 return cachedClient;
}
module.exports={getAliExpressDropshipClient};
