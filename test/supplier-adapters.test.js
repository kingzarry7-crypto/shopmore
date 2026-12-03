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
  assert.match(source, /live_api_enabled: false/);
  assert.doesNotMatch(source, /process\.env/);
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
  assert.match(source, /published: false/);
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
  assert.ok(!source.includes('process.env'));
});
