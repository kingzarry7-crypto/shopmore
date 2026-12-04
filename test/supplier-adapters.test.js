const test = require('node:test');
const assert = require('node:assert/strict');
const { PROVIDERS, normalizeSupplierProduct } = require('../lib/suppliers/registry');

const examples = {
  aliexpress: { product_id: 'ali-1', product_title: 'Cotton shirt', product_description: 'Soft cotton shirt', first_level_category_name: 'Fashion', target_sale_price: '12.50', shipping_cost: '2.50', target_currency: 'USD', product_main_image_url: 'https://images.example.com/ali.jpg', product_detail_url: 'https://www.aliexpress.com/item/ali-1.html', stock: 7 },
  cjdropshipping: { productId: 'cj-1', productName: 'Canvas bag', description: 'Reusable canvas bag', categoryName: 'Bags', sellPrice: '8', shippingCost: '1', currencyCode: 'USD', productImage: 'https://images.example.com/cj.jpg', productUrl: 'https://cjdropshipping.com/product/cj-1', availableStock: 9 },
  alibaba: { offerId: 'ab-1', subject: 'LED desk lamp', productDescription: 'Adjustable LED lamp', categoryName: 'Home', minPrice: '10', shippingCost: '2', tradeCurrency: 'USD', mainImage: 'https://images.example.com/ab.jpg', detailUrl: 'https://www.alibaba.com/product-detail/ab-1.html', availableQuantity: 12 }
};

test('all three supplier adapters normalize into the private import draft schema', () => {
  for (const provider of Object.keys(PROVIDERS)) {
    const draft = normalizeSupplierProduct(provider, examples[provider], { exchangeRate: 1500 });
    assert.equal(draft.supplier, provider);
    assert.equal(draft.markup_percent, 50);
    const expected = provider === 'aliexpress' ? 22500 : provider === 'cjdropshipping' ? 13500 : 18000;
    assert.equal(draft.landed_cost, expected);
    assert.equal(draft.suggested_price, Math.ceil(expected * 1.5));
    assert.equal(draft.status, undefined);
    assert.ok(draft.supplier_product_id);
    assert.ok(draft.image_url.startsWith('https://'));
  }
});

test('supplier adapter rejects unsupported providers, missing prices and unsafe URLs', () => {
  assert.throws(() => normalizeSupplierProduct('unknown', {}), /Unsupported/);
  assert.throws(() => normalizeSupplierProduct('aliexpress', { product_title: 'No price' }), /price greater than zero/);
  assert.throws(() => normalizeSupplierProduct('cjdropshipping', { productName: 'Bag', sellPrice: 2, productUrl: 'http://unsafe.example/item' }), /HTTPS/);
});

test('supplier adapters validate currency, stock and exchange rates', () => {
  assert.throws(() => normalizeSupplierProduct('alibaba', { subject: 'Lamp', minPrice: 2, tradeCurrency: 'US dollars' }), /ISO code/);
  assert.throws(() => normalizeSupplierProduct('alibaba', { subject: 'Lamp', minPrice: 2, availableQuantity: -1 }), /stock/);
  assert.throws(() => normalizeSupplierProduct('alibaba', { subject: 'Lamp', minPrice: 2 }, { exchangeRate: 0 }), /exchange rate/);
});

test('supplier connection endpoint exposes readiness only, never credentials', () => {
  const fs = require('node:fs');
  const source = fs.readFileSync(require.resolve('../api/admin/supplier-connections'), 'utf8');
  assert.match(source, /requireAdmin/);
  assert.match(source, /credentials_exposed: false/);
  assert.ok(source.includes("provider.id === 'cjdropshipping' && Boolean(process.env.CJ_API_KEY)"));
  assert.ok(source.includes("provider.id === 'aliexpress'"));
  assert.ok(source.includes('catalogue_search_enabled: cjEnabled || aliExpressSearchEnabled'));
  assert.ok(source.includes('import_enabled: cjEnabled'));
  assert.doesNotMatch(source, /SUPABASE_SERVICE_ROLE_KEY/);
});

test('supplier ingestion is admin-only, batch-limited and writes only to pending import drafts', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const source = fs.readFileSync(path.join(__dirname, '..', 'api', 'admin', 'supplier-imports.js'), 'utf8');
  const server = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
  assert.ok(source.indexOf('requireAdmin(req, res)') < source.indexOf("if (req.method !== 'POST')"));
  assert.match(source, /MAX_BATCH = 100/);
  assert.match(source, /normalizeSupplierProduct/);
  assert.match(source, /product_import_drafts/);
  assert.match(source, /published\s*:\s*false/);
  assert.doesNotMatch(source, /rest\/v1\/products(?:['"`])/);
  assert.match(server, /'\/api\/admin\/supplier-imports': '\.\/api\/admin\/supplier-imports\.js'/);
});

test('supplier prices reject ranges and preserve valid currency-formatted amounts', () => {
  const product = { productName: 'Test item', sellPrice: '1,250.75 USD', currencyCode: 'USD' };
  const normalized = normalizeSupplierProduct('cjdropshipping', product, { exchangeRate: 1500 });
  assert.equal(normalized.source_cost, 1250.75);
  assert.throws(() => normalizeSupplierProduct('cjdropshipping', {
    productName: 'Ranged item', sellPrice: '12.50–15.00'
  }), /single numeric amount/);
  assert.throws(() => normalizeSupplierProduct('cjdropshipping', {
    productName: 'Ranged item', sellPrice: '$12.50 - $15.00'
  }), /single numeric amount/);
});

test('supplier adapter rejects landed costs that exceed the database numeric range', () => {
  assert.throws(() => normalizeSupplierProduct('alibaba', {
    subject: 'Expensive item', minPrice: 1000000000
  }, { exchangeRate: 100000000 }), /database amount range/);
});

test('supplier status endpoint provides provider-specific official setup and API documentation links', () => {
  const fs = require('node:fs');
  const source = fs.readFileSync(require.resolve('../api/admin/supplier-connections'), 'utf8');
  assert.ok(source.includes('https://open.aliexpress.com/'));
  assert.ok(source.includes('https://www.cjdropshipping.com/my.html#/authorize/API'));
  assert.ok(source.includes('https://developer.alibaba.com/'));
  assert.ok(source.includes('api_docs_url'));
  assert.match(source, /Boolean\(process\.env\.CJ_API_KEY\)/);
  assert.doesNotMatch(source, /SUPABASE_SERVICE_ROLE_KEY/);
});

test('CJ catalogue search does not present unverified search stock as available inventory', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const search = fs.readFileSync(path.join(__dirname, '..', 'api', 'admin', 'cjdropshipping', 'search.js'), 'utf8');
  const html = fs.readFileSync(path.join(__dirname, '..', 'admin.html'), 'utf8');
  assert.doesNotMatch(search, /stock:\s*Number\(item\.(?:totalVerifiedInventory|warehouseInventoryNum)/);
  assert.match(html, /Verified warehouse stock only\. Live stock and destination-compatible freight are rechecked after selecting a variant/);
  assert.match(search, /source_cost_usd/);
  assert.match(search, /verified_only:\s*true/);
  assert.match(search, /verified_warehouse_filter:\s*1/);
  assert.match(html, /Verified warehouse stock only/);
  const client = fs.readFileSync(path.join(__dirname, '..', 'lib', 'suppliers', 'cjdropshipping-client.js'), 'utf8');
  assert.match(client, /verifiedWarehouse: 1/);
  assert.match(html, /Unverified factory\/supplier stock is excluded/);
});

test('CJ product details expose all HTTPS product photos and admin renders a selectable photo gallery', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const product = fs.readFileSync(path.join(__dirname, '..', 'api', 'admin', 'cjdropshipping', 'product.js'), 'utf8');
  const html = fs.readFileSync(path.join(__dirname, '..', 'admin.html'), 'utf8');
  assert.match(product, /productImageSet/);
  assert.match(product, /images:\s*\(Array\.isArray\(product\.productImageSet\)/);
  assert.match(html, /cj-product-details/);
  assert.match(html, /cj-product-description/);
  assert.match(html, /product\.description/);
  assert.match(html, /cj-photo-gallery/);
  assert.match(html, /cj-photo-main/);
  assert.match(html, /data-cj-image/);
  assert.match(html, /aria-pressed/);
  assert.match(html, /galleryImages=Array\.from\(new Set/);
  assert.match(html, /photoButton\.dataset\.cjImage/);
});

test('CJ supplier import uses item-only pricing and queues private drafts without a per-item freight quote', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const html = fs.readFileSync(path.join(__dirname, '..', 'admin.html'), 'utf8');
  const importer = fs.readFileSync(path.join(__dirname, '..', 'api', 'admin', 'cjdropshipping', 'import.js'), 'utf8');
  assert.match(html, /Add product using item price only/);
  assert.doesNotMatch(html, /quotes\\.sort\\(\\(a,b\\)=>Number\\(a\\.cost_usd\\)-Number\\(b\\.cost_usd\\)\\)/);
  assert.match(html, /queueCJProductAutomatically/);
  assert.match(html, /Freight is excluded from this product price/);
  assert.match(html, /Added to the private review queue/);
  assert.match(html, /Pending your review/);
  assert.match(importer, /landed_cost_ngn: normalized\.landed_cost/);
  assert.match(importer, /markup_percent: normalized\.markup_percent/);
  assert.match(importer, /suggested_price_ngn: normalized\.suggested_price/);
  assert.match(importer, /published:false,order_created:false/);
});

test('CJ API client authenticates once and searches the official Product List V2 endpoint', async () => {
  const { createCjClient } = require('../lib/suppliers/cjdropshipping-client');
  const calls = [];
  const fetchImpl = async (url, options) => {
    calls.push({ url: String(url), options });
    if (String(url).includes('/authentication/getAccessToken')) {
      return { ok: true, json: async () => ({ code: 200, result: true, data: { accessToken: 'test-access', refreshToken: 'test-refresh', accessTokenExpiryDate: new Date(Date.now() + 3600000).toISOString() } }) };
    }
    return { ok: true, json: async () => ({ code: 200, result: true, data: { pageNumber: 1, pageSize: 10, totalRecords: 1, content: [{ productList: [{ id: 'cj-1', nameEn: 'Bag', sellPrice: '8.50' }] }] } }) };
  };
  const client = createCjClient({ apiKey: 'private-api-key', fetchImpl });
  const result = await client.searchProducts({ keyword: 'canvas bag', size: 10 });
  assert.equal(result.products.length, 1);
  assert.equal(result.products[0].id, 'cj-1');
  assert.equal(calls.length, 2);
  assert.equal(new URL(calls[1].url).searchParams.get('verifiedWarehouse'), '1', 'catalogue search must request verified warehouse stock only');
  assert.ok(calls[1].url.includes('/product/listV2'));
  assert.equal(calls[1].options.headers['CJ-Access-Token'], 'test-access');
  assert.doesNotMatch(JSON.stringify(result), /private-api-key|test-access/);
});

test('CJ API client reads dedicated real-time product inventory and counts only verified stock', async () => {
  const { createCjClient, verifiedInventoryForVariant } = require('../lib/suppliers/cjdropshipping-client');
  const calls = [];
  const fetchImpl = async (url, options) => {
    calls.push({ url: String(url), options });
    if (String(url).includes('/authentication/getAccessToken')) {
      return { ok: true, json: async () => ({ code: 200, result: true, data: { accessToken: 'inventory-token', accessTokenExpiryDate: new Date(Date.now() + 3600000).toISOString() } }) };
    }
    return { ok: true, json: async () => ({ success: true, code: 200, data: {
      variantInventories: [
        { vid: 'vid-1', inventory: [
          { countryCode: 'CN', totalInventory: 12, cjInventory: 12, factoryInventory: 0, verifiedWarehouse: 1 },
          { countryCode: 'US', totalInventory: 100, cjInventory: 0, factoryInventory: 100, verifiedWarehouse: 2 }
        ] }
      ]
    } }) };
  };
  const client = createCjClient({ apiKey: 'private-api-key', fetchImpl });
  const result = await client.getInventoryByProductId({ productId: 'cj-product-1' });
  assert.ok(calls.some(call => call.url.includes('/product/stock/getInventoryByPid?pid=cj-product-1')));
  assert.equal(verifiedInventoryForVariant(result.inventory, 'vid-1', 'CN'), 12);
  assert.equal(verifiedInventoryForVariant(result.inventory, 'vid-1', 'US'), null);
  assert.equal(verifiedInventoryForVariant(result.inventory, 'missing', 'CN'), null);
  assert.equal(verifiedInventoryForVariant({ variantInventories: [
    { vid: 'vid-2', inventory: [{ countryCode: 'CN', totalInventory: 0, verifiedWarehouse: 1 }] }
  ] }, 'vid-2', 'CN'), 0);
  assert.doesNotMatch(JSON.stringify(result), /inventory-token|private-api-key/);
});

test('CJ verified inventory excludes factory inventory even when totalInventory includes both', () => {
  const { verifiedInventoryForVariant } = require('../lib/suppliers/cjdropshipping-client');
  const data = { variantInventories: [{
    vid: 'vest-gray-5xl',
    inventory: [{
      countryCode: 'CN',
      totalInventory: 11754,
      cjInventory: 1,
      factoryInventory: 11753,
      verifiedWarehouse: 1,
      stock: [
        { inventory: 0, factoryInventory: 11753 },
        { inventory: 1, factoryInventory: 0 }
      ]
    }]
  }] };
  assert.equal(verifiedInventoryForVariant(data, 'vest-gray-5xl', 'CN'), 1);
});

test('CJ API client validates product and shipping inputs and refreshes an expired token', async () => {
  const { createCjClient } = require('../lib/suppliers/cjdropshipping-client');
  let time = Date.now();
  const calls = [];
  const fetchImpl = async (url, options) => {
    calls.push({ url: String(url), body: options.body && JSON.parse(options.body) });
    if (String(url).includes('/authentication/getAccessToken')) {
      return { ok: true, json: async () => ({ code: 200, result: true, data: { accessToken: 'old-token', refreshToken: 'refresh-token', accessTokenExpiryDate: new Date(time + 1000).toISOString() } }) };
    }
    if (String(url).includes('/authentication/refreshAccessToken')) {
      return { ok: true, json: async () => ({ code: 200, result: true, data: { accessToken: 'new-token', refreshToken: 'refresh-token', accessTokenExpiryDate: new Date(time + 3600000).toISOString() } }) };
    }
    if (String(url).includes('/product/query')) {
      return { ok: true, json: async () => ({ code: 200, result: true, data: { pid: 'cj-1', variants: [] } }) };
    }
    return { ok: true, json: async () => ({ code: 200, result: true, data: [{ logisticName: 'CJ Packet', logisticPrice: 5, logisticAging: '8-14' }] }) };
  };
  const client = createCjClient({ apiKey: 'private-api-key', fetchImpl, now: () => time });
  await client.getProductDetails({ productId: 'cj-1' });
  time += 3000;
  await client.calculateFreight({ startCountryCode: 'CN', endCountryCode: 'NG', variantId: 'vid-1', quantity: 2 });
  assert.ok(calls.some(call => call.url.includes('/authentication/refreshAccessToken')));
  assert.deepEqual(calls.find(call => call.url.includes('/logistic/freightCalculate')).body.products, [{ quantity: 2, vid: 'vid-1' }]);
  await assert.rejects(() => client.calculateFreight({ startCountryCode: 'CHINA', endCountryCode: 'NG', variantId: 'vid' }), /two-letter/);
  await assert.rejects(() => client.searchProducts({ keyword: 'x' }), /2 to 200/);
});

test('CJ quote and draft import enforce one-unit pricing consistently', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const quote = fs.readFileSync(path.join(__dirname, '..', 'api', 'admin', 'cjdropshipping', 'shipping-quote.js'), 'utf8');
  const importer = fs.readFileSync(path.join(__dirname, '..', 'api', 'admin', 'cjdropshipping', 'import.js'), 'utf8');
  const html = fs.readFileSync(path.join(__dirname, '..', 'admin.html'), 'utf8');
  assert.match(quote, /quantity !== 1/);
  assert.match(importer, /quantity!==1/);
  assert.match(html, /name="quantity" min="1" max="1" step="1" value="1" readonly required/);
  assert.match(importer, /landed cost and suggested selling price match one unit/);
});

test('CJ shipping quote converts official USD freight totals into NGN and never submits an order', () => {
  const { quoteTotalUsd } = require('../api/admin/cjdropshipping/shipping-quote');
  assert.equal(quoteTotalUsd({ logisticPrice: 4, taxesFee: 1, clearanceOperationFee: 0.5 }), 5.5);
  assert.equal(quoteTotalUsd({ totalPostageFee: '7.25', logisticPrice: 4 }), 7.25);
});

test('CJ import rechecks verified real-time variant inventory and freight server-side', () => {
  const { availableInventory } = require('../api/admin/cjdropshipping/import');
  const inventory = { variantInventories: [{ vid: 'vid-1', inventory: [
    { countryCode: 'CN', totalInventory: 9, cjInventory: 9, factoryInventory: 0, verifiedWarehouse: 1 },
    { countryCode: 'US', totalInventory: 900, verifiedWarehouse: 2 }
  ] }] };
  assert.equal(availableInventory(inventory, 'vid-1', 'CN'), 9);
  assert.equal(availableInventory(inventory, 'vid-1', 'US'), null);
  assert.equal(availableInventory(inventory, 'missing', 'CN'), null);
  const fs = require('node:fs');
  const path = require('node:path');
  const source = fs.readFileSync(path.join(__dirname, '..', 'api', 'admin', 'cjdropshipping', 'import.js'), 'utf8');
  assert.match(source, /getInventoryByProductId/);
  assert.match(source, /calculateFreight/);
  assert.match(source, /product_import_drafts/);
  assert.match(source, /published\s*:\s*false/);
  assert.match(source, /order_created\s*:\s*false/);
  assert.doesNotMatch(source, /rest\/v1\/products(?:['"`])/);
});

test('CJ admin routes reuse one in-process client and access-token cache', () => {
  const previous = process.env.CJ_API_KEY;
  try {
    process.env.CJ_API_KEY = 'private-test-key';
    const { getCjClient } = require('../api/admin/cjdropshipping/_client');
    assert.strictEqual(getCjClient(), getCjClient());
  } finally {
    if (previous === undefined) delete process.env.CJ_API_KEY;
    else process.env.CJ_API_KEY = previous;
  }
});

test('admin inline scripts, including CJ supplier UI, parse as valid JavaScript', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const vm = require('node:vm');
  const html = fs.readFileSync(path.join(__dirname, '..', 'admin.html'), 'utf8');
  const lower = html.toLowerCase();
  const scripts = [];
  let cursor = 0;
  while (true) {
    const open = lower.indexOf('<script', cursor);
    if (open < 0) break;
    const openEnd = html.indexOf('>', open);
    if (openEnd < 0) break;
    const close = lower.indexOf('</script>', openEnd + 1);
    if (close < 0) break;
    const attributes = html.slice(open + 7, openEnd);
    const code = html.slice(openEnd + 1, close);
    if (!attributes.toLowerCase().includes('src=') && code.trim()) scripts.push(code);
    cursor = close + 9;
  }
  assert.ok(scripts.length > 0, 'Expected at least one inline admin script');
  scripts.forEach((code, index) => {
    assert.doesNotThrow(
      () => new vm.Script(code, { filename: 'admin.html inline script ' + index }),
      'Admin inline script ' + index + ' must parse'
    );
  });
  assert.ok(html.includes('id="cj-product-search-form"'));
  assert.ok(html.includes('data-cj-quote-form'));
  assert.ok(html.includes('data-cj-import'));
});

test('AliExpress affiliate API signs requests with the documented HMAC-MD5 scheme', async () => {
  const crypto = require('node:crypto');
  const { createAliExpressClient, signAliExpressParams, timestampGMT8 } = require('../lib/suppliers/aliexpress-client');
  const params = { app_key: '123', format: 'json', keywords: 'wireless earbuds' };
  const canonical = Object.keys(params).sort().map(key => key + params[key]).join('');
  const expected = crypto.createHmac('md5', 'secret').update(canonical, 'utf8').digest('hex').toUpperCase();
  assert.equal(signAliExpressParams(params, 'secret'), expected);
  assert.match(timestampGMT8(new Date('2026-12-03T00:00:00.000Z')), /^2026-12-03 0[8-9]:00:00$/);

  const calls = [];
  const client = createAliExpressClient({
    appKey: 'app-key-hidden',
    appSecret: 'app-secret-hidden',
    trackingId: 'shopmore',
    now: () => new Date('2026-12-03T00:00:00.000Z'),
    fetchImpl: async (url, options) => {
      calls.push({ url, options });
      return {
        ok: true,
        json: async () => ({
          aliexpress_affiliate_product_query_response: {
            resp_result: {
              resp_code: 200,
              resp_msg: 'success',
              result: {
                current_page_no: 1,
                current_record_count: 1,
                total_page_no: 1,
                total_record_count: 1,
                products: { product: [{
                  product_id: 12345,
                  product_title: 'Wireless earbuds',
                  product_detail_url: 'https://www.aliexpress.com/item/12345.html',
                  product_main_image_url: 'https://images.example.com/earbuds.jpg',
                  target_sale_price: '12.50',
                  target_sale_price_currency: 'USD',
                  lastest_volume: 25,
                  ship_to_days: 'ship to NG in 10 days'
                }] }
              }
            }
          }
        })
      };
    }
  });
  const result = await client.searchProducts({ keyword: 'wireless earbuds', shipToCountry: 'NG' });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, 'https://eco.taobao.com/router/rest');
  assert.equal(calls[0].options.method, 'POST');
  const body = new URLSearchParams(calls[0].options.body);
  assert.equal(body.get('method'), 'aliexpress.affiliate.product.query');
  assert.equal(body.get('ship_to_country'), 'NG');
  assert.equal(body.get('sign_method'), 'hmac');
  assert.ok(body.get('sign'));
  assert.equal(result.products[0].price, 12.5);
  assert.equal(result.products[0].stock_verified, false);
  assert.equal(result.products[0].shipping_cost_verified, false);
  assert.equal(result.products[0].import_ready, false);
  assert.doesNotMatch(JSON.stringify(result), /app-key-hidden|app-secret-hidden/);
});

test('AliExpress API rejects malformed queries and does not treat missing product data as importable', async () => {
  const { createAliExpressClient } = require('../lib/suppliers/aliexpress-client');
  const client = createAliExpressClient({
    appKey: 'key',
    appSecret: 'secret',
    fetchImpl: async () => ({ ok: true, json: async () => ({ aliexpress_affiliate_product_query_response: { resp_result: { resp_code: 200, result: { products: { product: [{ product_id: 1, product_title: 'No safe URL', target_sale_price: '5' }] } } } } }) })
  });
  await assert.rejects(() => client.searchProducts({ keyword: 'x' }), /2 to 200/);
  const result = await client.searchProducts({ keyword: 'earbuds' });
  assert.equal(result.products.length, 0);
});

test('AI supplier copy editor strips markup and enforces plain bounded text', () => {
  const { plainText } = require('../api/admin/product-imports/enrich');
  assert.equal(plainText('  <b>Wireless</b>  earbuds ', 150, 'title'), 'Wireless earbuds');
  assert.throws(() => plainText('   ', 150, 'title'), /empty/);
  assert.throws(() => plainText('x'.repeat(151), 150, 'title'), /exceeds/);
  assert.throws(() => plainText({ title: 'bad' }, 150, 'title'), /valid/);
});

test('AI supplier copy endpoint is admin-only, pending-only and only updates draft copy fields', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const source = fs.readFileSync(path.join(__dirname, '..', 'api', 'admin', 'product-imports', 'enrich.js'), 'utf8');
  const server = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
  assert.ok(source.indexOf('requireAdmin(req, res)') < source.indexOf("if (req.method !== 'POST')"));
  assert.match(source, /OPENAI_API_KEY/);
  assert.match(source, /AI_API_KEY/);
  assert.match(source, /status=eq\.pending/);
  assert.match(source, /JSON\.stringify\(\{ title, description \}\)/);
  assert.doesNotMatch(source, /rest\/v1\/products(?:['"`])/);
  assert.match(server, /'\/api\/admin\/product-imports\/enrich': '\.\/api\/admin\/product-imports\/enrich\.js'/);
  assert.match(source, /published: false/);
});

test('admin supplier import queue offers AI help and direct publish/reject actions', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const html = fs.readFileSync(path.join(__dirname, '..', 'admin.html'), 'utf8');
  assert.match(html, /data-import-enrich/);
  assert.match(html, /Ask AI for help/);
  assert.match(html, /data-import-approve=.*?>Publish/);
  assert.match(html, /data-import-reject=.*?>Reject/);
  assert.ok(html.includes("action:approve?'publish':'reject'"));
});

test('AliExpress image handling upgrades only official CDN HTTP URLs to HTTPS', () => {
  const { safeAliExpressImageUrl } = require('../lib/suppliers/aliexpress-dropship-client');
  assert.equal(safeAliExpressImageUrl('http://g01.a.alicdn.com/kf/example.jpg'), 'https://g01.a.alicdn.com/kf/example.jpg');
  assert.equal(safeAliExpressImageUrl('http://ae01.aliexpress-media.com/kf/example.jpg'), 'https://ae01.aliexpress-media.com/kf/example.jpg');
  assert.equal(safeAliExpressImageUrl('http://untrusted.example/image.jpg'), '');
  assert.equal(safeAliExpressImageUrl('https://untrusted.example/image.jpg'), 'https://untrusted.example/image.jpg');
  assert.equal(safeAliExpressImageUrl('http://user:pass@g01.a.alicdn.com/image.jpg'), '');
});

test('AliExpress parser preserves SKU minimum order quantities and fails closed when MOQ is missing or invalid', () => {
  const { minimumOrderQuantity, unwrapDropshipProduct } = require('../lib/suppliers/aliexpress-dropship-client');
  assert.equal(minimumOrderQuantity({ sku_bulk_order: '10' }), 10);
  assert.equal(minimumOrderQuantity({ sku_bulk_order: 1 }), 1);
  assert.equal(minimumOrderQuantity({ sku_bulk_order: 0 }), null);
  assert.equal(minimumOrderQuantity({}), null);
  assert.equal(minimumOrderQuantity({ sku_bulk_order: 'unknown' }), null);
  const result = unwrapDropshipProduct({
    aliexpress_ds_product_get_response: { rsp_code: '200', result: {
      ae_item_base_info_dto: { product_id: 32982857990, subject: 'Batch product' },
      ae_item_sku_info_dtos: { ae_item_sku_info_d_t_o: [{
        id: 'sku-bulk', sku_stock: true, sku_available_stock: 50, sku_price: '3.00', sku_bulk_order: 10
      }] }
    } }
  });
  assert.equal(result.variants[0].minimum_order_quantity, 10);
});

test('AliExpress dropshipper product parser extracts variant price and stock without exposing credentials', () => {
  const { unwrapDropshipProduct } = require('../lib/suppliers/aliexpress-dropship-client');
  const result = unwrapDropshipProduct({
    aliexpress_ds_product_get_response: {
      rsp_code: '200',
      result: {
        ae_item_base_info_dto: {
          product_id: 32982857990, subject: 'Wireless earbuds', currency_code: 'USD',
          product_status_type: 'onSelling', detail: '<p>Bluetooth earbuds</p>'
        },
        ae_item_sku_info_dtos: {
          ae_item_sku_info_d_t_o: [{
            id: '200000182:193', sku_code: 'EARBUDS-BLK', sku_stock: true,
            sku_price: '8.00', offer_sale_price: '6.50', sku_available_stock: 12,
            currency_code: 'USD',
            ae_sku_property_dtos: { ae_sku_property_d_t_o: [{ sku_property_name: 'Colour', sku_property_value: 'Black' }] }
          }]
        },
        ae_multimedia_info_dto: { image_urls: 'https://images.example.com/earbuds.jpg;http://g01.a.alicdn.com/kf/official.jpg;http://unsafe.example/skip.jpg' }
      }
    }
  });
  assert.equal(result.product.id, '32982857990');
  assert.equal(result.product.description, 'Bluetooth earbuds');
  assert.equal(result.product.image_url, 'https://images.example.com/earbuds.jpg');
  assert.equal(result.product.images[1], 'https://g01.a.alicdn.com/kf/official.jpg');
  assert.equal(result.variants[0].source_cost, 6.5);
  assert.equal(result.variants[0].available_stock, 12);
  assert.equal(result.variants[0].title, 'Colour: Black');
});

test('AliExpress dropshipper client signs product-detail and freight calls with the authorized session', async () => {
  const { createAliExpressDropshipClient } = require('../lib/suppliers/aliexpress-dropship-client');
  const calls = [];
  const client = createAliExpressDropshipClient({
    appKey: 'app-key-hidden', appSecret: 'app-secret-hidden', sessionKey: 'session-hidden',
    now: () => new Date('2026-12-03T00:00:00.000Z'),
    fetchImpl: async (url, options) => {
      const body = new URLSearchParams(options.body);
      calls.push({ url, method: body.get('method'), session: body.get('session'), body });
      if (body.get('method') === 'aliexpress.ds.product.get') {
        return { ok: true, json: async () => ({
          aliexpress_ds_product_get_response: { rsp_code: '200', result: {
            ae_item_base_info_dto: { product_id: 32982857990, subject: 'Earbuds', product_status_type: 'onSelling' },
            ae_item_sku_info_dtos: { ae_item_sku_info_d_t_o: [{
              id: 'sku-1', sku_price: '8', offer_sale_price: '6', currency_code: 'USD', sku_stock: true, sku_available_stock: 8
            }] }
          } }
        }) };
      }
      return { ok: true, json: async () => ({
        aliexpress_logistics_buyer_freight_calculate_response: { result: {
          success: true,
          aeop_freight_calculate_result_for_buyer_d_t_o_list: {
            aeop_freight_calculate_result_for_buyer_dto: [{
              success: true, error_code: 0, service_name: 'CAINIAO_STANDARD',
              estimated_delivery_time: '5-8 days', freight: { amount: '2.50', currency_code: 'USD' }
            }]
          }
        } }
      }) };
    }
  });
  const details = await client.getProductDetails({ productId: '32982857990', shipToCountry: 'NG' });
  assert.equal(details.variants[0].source_cost, 6);
  const quotes = await client.calculateFreight({
    productId: '32982857990', quantity: 1, originCountry: 'CN',
    destinationCountry: 'NG', price: 6, priceCurrency: 'USD'
  });
  assert.equal(quotes[0].cost, 2.5);
  assert.equal(calls.length, 2);
  assert.equal(calls[0].session, 'session-hidden');
  assert.equal(calls[0].method, 'aliexpress.ds.product.get');
  assert.equal(calls[1].method, 'aliexpress.logistics.buyer.freight.calculate');
  assert.equal(JSON.parse(calls[1].body.get('param_aeop_freight_calculate_for_buyer_d_t_o')).country_code, 'NG');
  assert.doesNotMatch(JSON.stringify(details) + JSON.stringify(quotes), /session-hidden|app-secret-hidden|app-key-hidden/);
});

test('AliExpress shipping quotes enforce one-unit landed-cost consistency', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const quote = fs.readFileSync(path.join(__dirname, '..', 'api', 'admin', 'aliexpress', 'shipping-quote.js'), 'utf8');
  assert.match(quote, /if\(quantity!==1\)/);
  assert.match(quote, /currently supports one unit per draft/);
});

test('AliExpress product lookup, quote and import require an explicit on-sale product status', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const product = fs.readFileSync(path.join(__dirname, '..', 'api', 'admin', 'aliexpress', 'product.js'), 'utf8');
  const quote = fs.readFileSync(path.join(__dirname, '..', 'api', 'admin', 'aliexpress', 'shipping-quote.js'), 'utf8');
  const importer = fs.readFileSync(path.join(__dirname, '..', 'api', 'admin', 'aliexpress', 'import.js'), 'utf8');
  assert.match(product, /String\(result\.product\.status\|\|''\)\.toLowerCase\(\)!=='onselling'/);
  assert.match(quote, /String\(product\.product\.status\|\|''\)\.toLowerCase\(\)!=='onselling'/);
  assert.match(importer, /String\(product\.status\|\|''\)\.toLowerCase\(\)!=='onselling'/);
});

test('AliExpress unit quote and import routes block supplier SKUs with a minimum order above one', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const quote = fs.readFileSync(path.join(__dirname, '..', 'api', 'admin', 'aliexpress', 'shipping-quote.js'), 'utf8');
  const importer = fs.readFileSync(path.join(__dirname, '..', 'api', 'admin', 'aliexpress', 'import.js'), 'utf8');
  assert.match(quote, /!Number\.isInteger\(minimumOrder\)\|\|minimumOrder!==1/);
  assert.match(importer, /!Number\.isInteger\(minimumOrder\)\|\|minimumOrder!==1/);
  assert.match(importer, /current ShopMore unit importer only supports one-unit SKUs/);
});

test('AliExpress dropshipper import is admin-only, rechecks stock/freight and persists drafts only', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const source = fs.readFileSync(path.join(__dirname, '..', 'api', 'admin', 'aliexpress', 'import.js'), 'utf8');
  const server = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
  assert.ok(source.indexOf('requireAdmin(req, res)') < source.indexOf("if(req.method!=='POST')"));
  assert.match(source, /getProductDetails/);
  assert.match(source, /calculateFreight/);
  assert.match(source, /product_import_drafts/);
  assert.match(source, /published:false/);
  assert.match(source, /order_created:false/);
  assert.doesNotMatch(source, /rest\/v1\/products(?:['"`])/);
  assert.match(server, /'\/api\/admin\/aliexpress\/product': '\.\/api\/admin\/aliexpress\/product\.js'/);
  assert.match(server, /'\/api\/admin\/aliexpress\/shipping-quote': '\.\/api\/admin\/aliexpress\/shipping-quote\.js'/);
  assert.match(server, /'\/api\/admin\/aliexpress\/import': '\.\/api\/admin\/aliexpress\/import\.js'/);
});

test('AliExpress status keeps affiliate search and dropshipper import permissions separate', () => {
  const fs = require('node:fs');
  const source = fs.readFileSync(require.resolve('../api/admin/supplier-connections'), 'utf8');
  assert.match(source, /ALIEXPRESS_SESSION_KEY/);
  assert.match(source, /aliExpressImportEnabled/);
  assert.match(source, /import_enabled: cjEnabled \|\| aliExpressImportEnabled/);
});

test('Alibaba buyer API lists prior suppliers and reads products from an authorized supplier', async () => {
  const { createAlibabaBuyerClient } = require('../lib/suppliers/alibaba-buyer-client');
  const calls = [];
  const client = createAlibabaBuyerClient({
    appKey: 'alibaba-key-hidden', appSecret: 'alibaba-secret-hidden', sessionKey: 'alibaba-session-hidden',
    now: () => new Date('2026-12-03T00:00:00.000Z'),
    fetchImpl: async (url, options) => {
      const body = new URLSearchParams(options.body);
      calls.push({ method: body.get('method'), body });
      if (body.get('method') === 'alibaba.procurement.mysupplier.list') {
        return { ok: true, json: async () => ({
          alibaba_procurement_mysupplier_list_response: {
            result: { success: true, curr_page: 0, page_size: 10, total_item: 2, supplier_id_enc_list: { string: ['supplier-enc-1', 'supplier-enc-2'] } }
          }
        }) };
      }
      return { ok: true, json: async () => ({
        alibaba_procurement_supplier_items_get_response: {
          result: { success: true, curr_page: 0, page_size: 1, total_order_count: 1,
            product_list: { product_detail_dto: [{ id: 123, subject: 'USB desk fan', description: '<p>Small desk fan</p>', price_range: '3.00~5.00', product_detail_url: 'www.alibaba.com/product/123.htm' }] } }
        }
      }) };
    }
  });
  const suppliers = await client.listPreviouslyOrderedSuppliers();
  assert.deepEqual(suppliers.supplier_ids, ['supplier-enc-1', 'supplier-enc-2']);
  const products = await client.getPreviouslyOrderedProducts({ sellerAccountId: 'supplier-enc-1' });
  assert.equal(products.products[0].title, 'USB desk fan');
  assert.equal(products.products[0].description, 'Small desk fan');
  assert.equal(products.products[0].price_range, '3.00~5.00');
  assert.equal(products.products[0].import_ready, false);
  assert.equal(calls[0].method, 'alibaba.procurement.mysupplier.list');
  assert.equal(calls[1].method, 'alibaba.procurement.supplier.items.get');
  assert.equal(JSON.parse(calls[1].body.get('product_list_query')).seller_account_id, 'supplier-enc-1');
  assert.equal(calls[0].body.get('session'), 'alibaba-session-hidden');
  assert.doesNotMatch(JSON.stringify(suppliers) + JSON.stringify(products), /alibaba-secret-hidden|alibaba-session-hidden/);
});

test('Alibaba buyer endpoints are admin-only and never create import drafts', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const suppliers = fs.readFileSync(path.join(__dirname, '..', 'api', 'admin', 'alibaba', 'suppliers.js'), 'utf8');
  const products = fs.readFileSync(path.join(__dirname, '..', 'api', 'admin', 'alibaba', 'supplier-products.js'), 'utf8');
  const server = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
  assert.ok(suppliers.indexOf('requireAdmin(req, res)') < suppliers.indexOf("if (req.method !== 'POST')"));
  assert.ok(products.indexOf('requireAdmin(req, res)') < products.indexOf("if (req.method !== 'POST')"));
  assert.match(suppliers, /history_only: true/);
  assert.match(products, /import_enabled: false/);
  assert.doesNotMatch(suppliers + products, /product_import_drafts|rest\/v1\/products/);
  assert.match(server, /'\/api\/admin\/alibaba\/suppliers': '\.\/api\/admin\/alibaba\/suppliers\.js'/);
  assert.match(server, /'\/api\/admin\/alibaba\/supplier-products': '\.\/api\/admin\/alibaba\/supplier-products\.js'/);
});

test('AliExpress admin variant options disclose the supplier minimum quantity', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const html = fs.readFileSync(path.join(__dirname, '..', 'admin.html'), 'utf8');
  assert.match(html, /v\.minimum_order_quantity===1/);
  assert.match(html, /MOQ '\+\(Number\.isInteger\(v\.minimum_order_quantity\)\?Number\(v\.minimum_order_quantity\):'unknown'\)/);
});


test('CJ catalogue search keeps price ranges visible and exposes exact price only for scalar values', () => {
  const { exactCataloguePrice } = require('../api/admin/cjdropshipping/search');
  assert.equal(exactCataloguePrice('8.70'), 8.7);
  assert.equal(exactCataloguePrice('USD 8.70'), 8.7);
  assert.equal(exactCataloguePrice('8.7 -- 10.19'), null);
  assert.equal(exactCataloguePrice(null), null);
  const source = require('node:fs').readFileSync(require.resolve('../api/admin/cjdropshipping/search'), 'utf8');
  assert.match(source, /source_price_label/);
  assert.match(source, /filter\(item => item\.id && item\.title\)/);
  assert.match(source, /size > 100/);
});

test('CJ admin search is paginated and does not require FX conversion before catalogue discovery', () => {
  const html = require('node:fs').readFileSync(require.resolve('../admin.html'), 'utf8');
  assert.match(html, /id="cj-load-more"/);
  assert.match(html, /async function loadCJSearchPage\(page,append\)/);
  assert.match(html, /optional for search/);
  assert.match(html, /placeholder="Needed when quoting shipping"/);
});

test('CJ live connection diagnostic is protected and performs read-only catalogue search', () => {
  const source = require('node:fs').readFileSync(require.resolve('../api/admin/cjdropshipping/test'), 'utf8');
  const server = require('node:fs').readFileSync(require.resolve('../server.js'), 'utf8');
  assert.ok(source.indexOf('requireAdmin(req, res)') < source.indexOf("if (req.method !== 'POST')"));
  assert.match(source, /process\.env\.CJ_API_KEY/);
  assert.match(source, /searchProducts/);
  assert.match(source, /total_records/);
  assert.doesNotMatch(source, /product_import_drafts|createSourcing|createOrder/i);
  assert.match(server, /\/api\/admin\/cjdropshipping\/test/);
});


test('CJ product details expose unverified factory stock without treating it as importable stock', () => {
  const { inventorySummaryForVariant } = require('../api/admin/cjdropshipping/product');
  const summary = inventorySummaryForVariant({
    variantInventories: [{
      vid: 'variant-1',
      inventory: [
        { countryCode: 'CN', totalInventory: 12000, cjInventory: 0, factoryInventory: 12000, verifiedWarehouse: 2 },
        { countryCode: 'US', totalInventory: 7, cjInventory: 7, factoryInventory: 0, verifiedWarehouse: 1 },
        { countryCode: 'GB', totalInventory: 4, verifiedWarehouse: 0 },
        { countryCode: '1Z', totalInventory: 99, verifiedWarehouse: 1 },
        { countryCode: 'DE', totalInventory: -1, verifiedWarehouse: 1 }
      ]
    }]
  }, 'variant-1');
  assert.deepEqual(summary, [
    { country_code: 'CN', available: 12000, verification_status: 'unverified' },
    { country_code: 'GB', available: 4, verification_status: 'unknown' },
    { country_code: 'US', available: 7, verification_status: 'verified' }
  ]);
});

test('CJ variant UI displays every variant but disables shipping quotes without verified stock', () => {
  const html = require('node:fs').readFileSync(require.resolve('../admin.html'), 'utf8');
  assert.match(html, /All supplier variants/);
  assert.match(html, /Unverified supplier\/factory stock/);
  assert.match(html, /requires verified warehouse stock/);
  assert.match(html, /data-cj-quote-submit/);
  assert.match(html, /quote\.disabled=!available\.length/);
});


test('CJ variant details span the product card and stay readable on narrow mobile screens', () => {
  const html = require('node:fs').readFileSync(require.resolve('../admin.html'), 'utf8');
  assert.match(html, /\.product-row\[data-cj-product-card\]\s*\{[\s\S]*?grid-template-columns:48px minmax\(0,1fr\)/);
  assert.match(html, /\[data-cj-product-detail\]\s*\{[\s\S]*?grid-column:1 \/ -1/);
  assert.match(html, /\[data-cj-quote-form\]\s*\{[\s\S]*?grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/);
  assert.match(html, /@media\(max-width:560px\)[\s\S]*?grid-template-columns:minmax\(0,1fr\)/);
  assert.match(html, /\[data-cj-stock-status\] p[\s\S]*?word-break:normal/);
  assert.match(html, /\[data-cj-quote-submit\][\s\S]*?min-height:48px/);
});

test('import draft publish updates the current card without re-rendering or reloading the admin dashboard', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const html = fs.readFileSync(path.join(__dirname, '..', 'admin.html'), 'utf8');
  const start = html.indexOf("const approve=event.target.closest('[data-import-approve]')");
  const end = html.indexOf("\n});", start);
  assert.ok(start >= 0 && end > start, 'import publish click handler should exist');
  const handler = html.slice(start, end);
  assert.match(handler, /await api\('\/api\/admin\/product-imports'/);
  assert.match(handler, /button\.closest\('\.product-row'\)/);
  assert.match(handler, /status\.textContent='Published'/);
  assert.match(handler, /actions\.remove\(\)/);
  assert.match(handler, /Product published successfully/);
  assert.doesNotMatch(handler, /loadProductImports\(\)|loadDashboard\(\)/);
});
