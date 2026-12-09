const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

test('product importer endpoint requires administrator authentication before any operation', () => {
  const source = fs.readFileSync(path.join(__dirname, '..', 'api', 'admin', 'product-imports.js'), 'utf8');
  assert.ok(source.indexOf('requireAdmin(req, res)') < source.indexOf("if (req.method === 'GET')"));
  assert.match(source, /MAX_BATCH = 100/);
  assert.match(source, /status: 'publishing'/);
  assert.match(source, /status: 'approved'/);
  assert.match(source, /safeHttps/);
});

test('CSV draft normalization rejects zero supplier cost and invalid currency codes', () => {
  const { normalizeDraft } = require('../api/admin/product-imports');
  const base = {
    supplier: 'other',
    title: 'Sample item',
    description: 'Sample description',
    category: 'Home',
    source_cost: 10,
    shipping_cost: 2,
    currency: 'USD',
    exchange_rate: 1500
  };
  assert.throws(() => normalizeDraft({ ...base, source_cost: 0 }), /greater than zero/);
  assert.throws(() => normalizeDraft({ ...base, currency: 'US Dollars' }), /three-letter ISO code/);
  assert.equal(normalizeDraft(base).currency, 'USD');
  assert.equal(normalizeDraft(base).suggested_price, 22500, '50% markup applies to item cost only; recorded freight is excluded');
});

test('CSV draft normalization rejects landed costs and suggested prices above numeric(14,2)', () => {
  const { normalizeDraft } = require('../api/admin/product-imports');
  const base = {
    supplier: 'other',
    title: 'Sample item',
    description: 'Sample description',
    category: 'Home',
    source_cost: 1000000000,
    shipping_cost: 0,
    currency: 'USD',
    exchange_rate: 100000000
  };
  assert.throws(() => normalizeDraft(base), /database amount range/);
});

test('supplier import review cards display recorded stock, SKU, conversion and freight details', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'admin.html'), 'utf8');
  assert.match(html, /function renderImportDraftDetails\(item\)/);
  assert.match(html, /Recorded supplier stock:/);
  assert.match(html, /Supplier SKU \/ reference:/);
  assert.match(html, /Conversion: 1 /);
  assert.match(html, /Freight service:/);
  assert.match(html, /raw\.shipping_quote/);
  assert.match(html, /raw\.freight_quote/);
});

test('live supplier revalidation refreshes cost, stock and freight snapshots before approval', async () => {
  const { makeSnapshot, snapshotChanged, revalidateSupplierDraft } = require('../api/admin/_supplier-draft-revalidation');
  const cjDraft = {
    supplier: 'cjdropshipping',
    exchange_rate: 1500,
    source_cost: 10,
    shipping_cost: 2,
    source_stock: 5,
    landed_cost: 18000,
    suggested_price: 27000,
    raw_data: {
      cj_product_id: 'cj-1',
      variant_id: 'vid-1',
      shipping_quote: { method: 'CJ Packet', origin_country: 'CN', destination_country: 'NG', quantity: 1, delivery_estimate: '8-14 days' }
    }
  };
  const cjClient = {
    getProductDetails: async () => ({ product: { sellPrice: 9, variants: [{ vid: 'vid-1', variantSellPrice: 9 }] } }),
    getInventoryByProductId: async () => ({ request_id: 'inventory-new', inventory: {
      variantInventories: [{ vid: 'vid-1', inventory: [{ countryCode: 'CN', totalInventory: 7, cjInventory: 7, factoryInventory: 0, verifiedWarehouse: 1 }] }]
    } }),
    calculateFreight: async () => ({ request_id: 'freight-new', options: [{ logisticName: 'CJ Packet', logisticPrice: 1.5 }] })
  };
  const snapshot = await revalidateSupplierDraft(cjDraft, { cjClient });
  assert.equal(snapshot.source_cost, 9);
  assert.equal(snapshot.shipping_cost, 1.5);
  assert.equal(snapshot.source_stock, 7);
  assert.equal(snapshot.suggested_price, Math.ceil(9 * 1500 * 1.5), 'refreshed freight must not inflate the item price');
  assert.equal(snapshot.raw_data.inventory_request_id, 'inventory-new');
  assert.equal(snapshotChanged(cjDraft, snapshot), true);

  const aliDraft = {
    supplier: 'aliexpress',
    exchange_rate: 1500,
    source_cost: 6,
    shipping_cost: 2,
    source_stock: 4,
    raw_data: {
      aliexpress_product_id: '32982857990',
      sku_id: 'sku-1',
      freight_quote: { service_name: 'CAINIAO', origin_country: 'CN', destination_country: 'NG', quantity: 1 }
    }
  };
  const aliExpressClient = {
    getProductDetails: async () => ({ product: { status: 'onSelling' }, variants: [{
      id: 'sku-1', minimum_order_quantity: 1, stock_verified: true, available_stock: 8, source_cost: 7, currency: 'USD'
    }] }),
    calculateFreight: async () => [{ service_name: 'CAINIAO', cost: 2.25, currency: 'USD', delivery_estimate: '6-10 days' }]
  };
  const aliSnapshot = await revalidateSupplierDraft(aliDraft, { aliExpressClient });
  assert.equal(aliSnapshot.source_cost, 7);
  assert.equal(aliSnapshot.shipping_cost, 2.25);
  assert.equal(aliSnapshot.source_stock, 8);
  assert.equal(snapshotChanged(aliDraft, aliSnapshot), true);
});

test('CJ product-only drafts revalidate verified stock without requesting per-item freight', async () => {
  const { revalidateSupplierDraft } = require('../api/admin/_supplier-draft-revalidation');
  const draft = {
    supplier: 'cjdropshipping', exchange_rate: 1500, source_cost: 10,
    shipping_cost: 0, source_stock: 3, raw_data: {
      cj_product_id: 'cj-2', variant_id: 'vid-2',
      origin_country: 'CN', destination_country: 'NG'
    }
  };
  const cjClient = {
    getProductDetails: async () => ({ product: { sellPrice: 8, variants: [{ vid: 'vid-2', variantSellPrice: 8 }] } }),
    getInventoryByProductId: async () => ({ request_id: 'inventory-only', inventory: {
      variantInventories: [{ vid: 'vid-2', inventory: [{ countryCode: 'CN', totalInventory: 6, cjInventory: 6, factoryInventory: 0, verifiedWarehouse: 1 }] }]
    } }),
    calculateFreight: async () => { throw new Error('Freight must not be requested for product pricing'); }
  };
  const snapshot = await revalidateSupplierDraft(draft, { cjClient });
  assert.equal(snapshot.source_cost, 8);
  assert.equal(snapshot.shipping_cost, 0);
  assert.equal(snapshot.suggested_price, 18000);
  assert.equal(snapshot.source_stock, 6);
  assert.equal(snapshot.raw_data.shipping_quote.method, '');
});

test('legacy CJ drafts infer the product and selected variant IDs and refresh the complete supplier option list', async () => {
  const { revalidateSupplierDraft } = require('../api/admin/_supplier-draft-revalidation');
  const draft = {
    supplier: 'cjdropshipping', exchange_rate: 1500, currency: 'USD',
    source_cost: 1.93, shipping_cost: 0, source_stock: 5,
    supplier_product_id: 'cj-2:vid-2',
    raw_data: { product_id: 'cj-2:vid-2', variant_id: 'vid-2', origin_country: 'CN' }
  };
  const cjClient = {
    getProductDetails: async ({ productId }) => {
      assert.equal(productId, 'cj-2');
      return { product: { sellPrice: 1.93, variants: [
        { vid: 'vid-2', variantSku: 'SILVER-IPHONE', variantNameEn: 'Bright silver Iphone 14', variantKey: 'Bright silver-Iphone 14', variantSellPrice: 1.93 },
        { vid: 'vid-3', variantSku: 'GOLD-IPHONE', variantNameEn: 'Bright gold Iphone 14', variantKey: 'Bright gold-Iphone 14', variantSellPrice: 2.01 }
      ] } };
    },
    getInventoryByProductId: async () => ({ request_id: 'inventory', inventory: { variantInventories: [
      { vid: 'vid-2', inventory: [{ countryCode: 'CN', totalInventory: 5, cjInventory: 5, factoryInventory: 0, verifiedWarehouse: 1 }] },
      { vid: 'vid-3', inventory: [{ countryCode: 'CN', totalInventory: 7, cjInventory: 7, factoryInventory: 0, verifiedWarehouse: 1 }] }
    ] } })
  };
  const refreshed = await revalidateSupplierDraft(draft, { cjClient });
  assert.equal(refreshed.raw_data.cj_product_id, 'cj-2');
  assert.equal(refreshed.raw_data.variants.length, 2);
  assert.equal(refreshed.raw_data.variants[1].id, 'vid-3');
  assert.equal(refreshed.raw_data.variants[1].stock, 7);
});

test('AliExpress approval revalidation fails closed if the product is not explicitly on sale', async () => {
  const { revalidateSupplierDraft } = require('../api/admin/_supplier-draft-revalidation');
  const draft = {
    supplier: 'aliexpress',
    exchange_rate: 1500,
    raw_data: {
      aliexpress_product_id: '32982857990',
      sku_id: 'sku-1',
      freight_quote: { service_name: 'CAINIAO', origin_country: 'CN', destination_country: 'NG', quantity: 1 }
    }
  };
  const aliExpressClient = {
    getProductDetails: async () => ({ product: { status: '' }, variants: [{ id: 'sku-1', minimum_order_quantity: 1, stock_verified: true, available_stock: 5, source_cost: 5, currency: 'USD' }] })
  };
  await assert.rejects(
    () => revalidateSupplierDraft(draft, { aliExpressClient }),
    error => error.status === 409 && /not confirmed.*currently on sale/.test(error.message)
  );
});

test('supplier drafts without a provider API snapshot do not require live revalidation', async () => {
  const { revalidateSupplierDraft } = require('../api/admin/_supplier-draft-revalidation');
  assert.equal(await revalidateSupplierDraft({
    supplier: 'other',
    raw_data: { title: 'CSV supplied product' }
  }), null);
});

test('supplier import migration keeps drafts private and restricts markup to 50 percent', () => {
  const source = fs.readFileSync(path.join(__dirname, '..', 'supabase', 'migrations', '202612030001_product_import_drafts.sql'), 'utf8');
  assert.match(source, /markup_percent numeric\(5,2\) not null default 50 check \(markup_percent = 50\)/);
  assert.match(source, /enable row level security/i);
  assert.match(source, /revoke all on public\.product_import_drafts from anon, authenticated/i);
  assert.match(source, /unique index/i);
});

test('supplier approval revalidation refreshes the complete option list before publishing', async () => {
  const { revalidateSupplierDraft, snapshotChanged } = require('../api/admin/_supplier-draft-revalidation');
  const draft = {
    supplier: 'aliexpress', exchange_rate: 1500, currency: 'USD', source_cost: 4,
    raw_data: {
      aliexpress_product_id: '32982857990', sku_id: 'sku-black-m',
      variants: [{ id: 'sku-black-m', source_cost: 4, currency: 'USD', stock: 2, attributes: { Colour: 'Black', Size: 'M' } }],
      freight_quote: { service_name: 'CAINIAO', origin_country: 'CN', destination_country: 'NG', quantity: 1 }
    }
  };
  const client = {
    getProductDetails: async () => ({ product: { status: 'onSelling' }, variants: [
      { id: 'sku-black-m', title: 'Black / M', sku: 'BLACK-M', attributes: { Colour: 'Black', Size: 'M' }, minimum_order_quantity: 1, stock_verified: true, available_stock: 5, source_cost: 4, currency: 'USD' },
      { id: 'sku-white-l', title: 'White / L', sku: 'WHITE-L', attributes: { Colour: 'White', Size: 'L' }, minimum_order_quantity: 1, stock_verified: true, available_stock: 3, source_cost: 5, currency: 'USD' }
    ] }),
    calculateFreight: async () => [{ service_name: 'CAINIAO', cost: 2, currency: 'USD' }]
  };
  const refreshed = await revalidateSupplierDraft(draft, { aliExpressClient: client });
  assert.equal(refreshed.raw_data.variants.length, 2);
  assert.deepEqual(refreshed.raw_data.variants[1].attributes, { Colour: 'White', Size: 'L' });
  assert.equal(refreshed.raw_data.variants[1].stock, 3);
  assert.equal(snapshotChanged(draft, refreshed), true);
});

test('supplier import queue offers Publish, Reject and Ask AI for help without an approval step', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'admin.html'), 'utf8');
  const endpoint = fs.readFileSync(path.join(__dirname, '..', 'api', 'admin', 'product-imports.js'), 'utf8');
  assert.match(html, /data-import-approve=.*?>Publish/);
  assert.match(html, /data-import-reject=.*?>Reject/);
  assert.match(html, /data-import-enrich=.*?>Ask AI for help/);
  assert.ok(html.includes("action:approve?'publish':'reject'"));
  assert.match(html, /item\.status==='pending'\?'Ready to publish'/);
  assert.match(endpoint, /\['publish', 'approve', 'reject'\]/);
  assert.match(endpoint, /status: 'published'/);
  assert.doesNotMatch(html, /Approve &amp; publish|Approve & publish/);
});



test('supplier publish preserves sold-out options and reconciles every SKU on a retry', () => {
  const endpoint = fs.readFileSync(path.join(__dirname, '..', 'api', 'admin', 'product-imports.js'), 'utf8');
  assert.match(endpoint, /active: true, sort_order: index/);
  assert.match(endpoint, /const existingBySku = new Map\(existingVariants\.map/);
  assert.match(endpoint, /const inserts = \[\]/);
  assert.match(endpoint, /const updates = \[\]/);
  assert.match(endpoint, /existingByAttributes/);
  assert.match(endpoint, /matchedExisting/);
  assert.match(endpoint, /active: true, sort_order: variant\.sort_order/);
  assert.match(endpoint, /const incomingSkus = new Set/);
  assert.match(endpoint, /active: false/);
  assert.doesNotMatch(endpoint, /Jumia variants could not be created/);
});

test('CJ product details render sanitized description text and reuse embedded photos in the gallery', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'admin.html'), 'utf8');
  assert.match(html, /function extractCJDescriptionAndImages\(description\)/);
  assert.match(html, /const descriptionContent=extractCJDescriptionAndImages\(product\.description\)/);
  assert.match(html, /descriptionContent\.images/);
  assert.match(html, /escapeHtml\(descriptionContent\.text\)/);
  assert.doesNotMatch(html, /escapeHtml\(product\.description\)/);
});

test('supplier publish feedback uses a compact storefront toast and distinguishes refreshed drafts from published products', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'admin.html'), 'utf8');
  assert.match(html, /#toast-root\{position:static/);
  assert.match(html, /\.shopmore-toast-notice\.is-visible/);
  assert.match(html, /bottom:calc\(76px \+ env\(safe-area-inset-bottom/);
  assert.match(html, /Product published successfully\. You can continue working on this screen\./);
  assert.match(html, /This draft was not published/);
  assert.match(html, /changed\?'warning':'error'/);
  assert.doesNotMatch(html, /top:50%;left:50%;right:auto;bottom:auto/);
});

test('admin API errors retain HTTP status for supplier revalidation handling', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'admin.html'), 'utf8');
  assert.match(html, /error\.status=r\.status/);
});


test('supplier revalidation ignores variant ordering, display labels and object-key order but detects price, stock and option changes', () => {
  const { snapshotChanged } = require('../api/admin/_supplier-draft-revalidation');
  const draft = {
    source_cost: 4, shipping_cost: 2, source_stock: 5, landed_cost: 6000, suggested_price: 9000,
    supplier: 'cjdropshipping',
    raw_data: { variants: [
      { id: 'v1', sku: 'SKU-1', title: 'Black / M', currency: 'USD', source_cost: 4, stock: 5, attributes: { Colour: 'Black', Size: 'M' }, image_url: 'https://old.example/a.jpg' },
      { id: 'v2', sku: 'SKU-2', title: 'White / L', currency: 'USD', source_cost: 5, stock: 3, attributes: { Colour: 'White', Size: 'L' } }
    ] }
  };
  const refreshed = {
    ...draft,
    raw_data: { variants: [
      { id: 'v2', sku: 'SKU-2', title: 'White L', currency: 'usd', source_cost: 5, stock: 3, attributes: { Size: 'L', Colour: 'White' } },
      { id: 'v1', sku: 'SKU-1', title: 'Black M', currency: 'usd', source_cost: 4, stock: 5, attributes: { Size: 'M', Colour: 'Black' }, image_url: 'https://new.example/a.jpg' }
    ] }
  };
  assert.equal(snapshotChanged(draft, refreshed), false, 'non-material supplier response differences must not force another review');
  const changedPrice = structuredClone(refreshed);
  changedPrice.raw_data.variants[1].source_cost = 4.25;
  assert.equal(snapshotChanged(draft, changedPrice), true, 'a real variant price change must require review');
  const changedStock = structuredClone(refreshed);
  changedStock.raw_data.variants[1].stock = 2;
  assert.equal(snapshotChanged(draft, changedStock), true, 'a real variant stock change must require review');
  const changedOption = structuredClone(refreshed);
  changedOption.raw_data.variants[1].attributes.Colour = 'Blue';
  assert.equal(snapshotChanged(draft, changedOption), true, 'a real option change must require review');
});

test('CJ apparel variant keys preserve full colour and size when variantProperty is empty', () => {
  const { parseCjVariantAttributes } = require('../lib/suppliers/cjdropshipping-variants');
  const description = '<p>Product information:<br/>Color: gray, black, blue<br/> Size: S,M,L</p>';
  const cases = [
    ['Flower Gray-S', { Color: 'Flower Gray', Size: 'S' }],
    ['Flower Gray-M', { Color: 'Flower Gray', Size: 'M' }],
    ['Black-L', { Color: 'Black', Size: 'L' }],
    ['Blue-M', { Color: 'Blue', Size: 'M' }]
  ];
  for (const [variantKey, expected] of cases) {
    assert.deepEqual(parseCjVariantAttributes({ variantKey, variantNameEn: 'Sweater ' + variantKey, variantProperty: '[]' }, description), expected);
  }
});

test('CJ bag variant keys preserve colour and dimensional size attributes', () => {
  const { parseCjVariantAttributes } = require('../lib/suppliers/cjdropshipping-variants');
  const cases = [
    ['Taro Purple-23x5.5x17cm', { Color: 'Taro Purple', Size: '23x5.5x17cm' }],
    ['Sand Color-30x10.5x20cm', { Color: 'Sand Color', Size: '30x10.5x20cm' }],
    ['Army Green-23x5.5x17cm', { Color: 'Army Green', Size: '23x5.5x17cm' }]
  ];
  for (const [variantKey, expected] of cases) {
    assert.deepEqual(parseCjVariantAttributes({ variantKey, variantNameEn: variantKey }, ''), expected);
  }
});


test('CJ importer normalizes supplier property arrays and objects into separate attributes', () => {
  const { parseCjVariantAttributes } = require('../lib/suppliers/cjdropshipping-variants');
  assert.deepEqual(parseCjVariantAttributes({
    variantProperty: '[{"propertyNameEn":"Color","propertyValueEn":"Army Green"},{"propertyNameEn":"Size","propertyValueEn":"30x10.5x20cm"}]'
  }, ''), { Color: 'Army Green', Size: '30x10.5x20cm' });
  assert.deepEqual(parseCjVariantAttributes({
    variantProperty: { Colour: 'Taro Purple', Size: '23x5.5x17cm' }
  }, ''), { Color: 'Taro Purple', Size: '23x5.5x17cm' });
  assert.deepEqual(parseCjVariantAttributes({
    variantNameEn: 'Soft Black-30x10.5x20cm'
  }, ''), { Color: 'Soft Black', Size: '30x10.5x20cm' });
});


test('supplier import queue provides sequential Publish All for pending drafts with per-product failure handling', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'admin.html'), 'utf8');
  assert.match(html, /id="product-import-publish-all"/);
  assert.match(html, /function publishAllProductImports\(button\)/);
  assert.match(html, /queue\.querySelectorAll\('\[data-import-approve\]'\)/);
  assert.match(html, /for\(let index=0;index<buttons\.length;index\+\+\)/);
  assert.match(html, /action:'publish'/);
  assert.match(html, /Bulk publish finished:/);
  assert.match(html, /Products that need review will remain unpublished/);
});

test('supplier import deletion removes only pending and rejected drafts in bounded bulk batches', () => {
  const endpoint = fs.readFileSync(path.join(__dirname, '..', 'api', 'admin', 'product-imports.js'), 'utf8');
  assert.match(endpoint, /req\.method === 'DELETE'/);
  assert.match(endpoint, /status=in\.\(pending,rejected\)/);
  assert.match(endpoint, /ids\.length > MAX_BATCH/);
  assert.doesNotMatch(endpoint.slice(endpoint.indexOf("if (req.method === 'DELETE')"), endpoint.indexOf("if (req.method === 'PATCH')")), /status=in\.\(approved|publishing/);
  const html = fs.readFileSync(path.join(__dirname, '..', 'admin.html'), 'utf8');
  assert.match(html, /id="product-import-delete-unpublished"/);
  assert.match(html, /function deleteUnpublishedProductImports\(button\)/);
  assert.match(html, /Published products will not be touched/);
});

test('supplier publish reconciles existing options by unique attributes and deduplicates incoming options', () => {
  const endpoint = fs.readFileSync(path.join(__dirname, '..', 'api', 'admin', 'product-imports.js'), 'utf8');
  assert.match(endpoint, /select=id,sku,attributes/);
  assert.match(endpoint, /existingByAttributes/);
  assert.match(endpoint, /variantAttributeKey/);
  assert.match(endpoint, /normalizedVariantRows/);
  assert.match(endpoint, /matchedExisting/);
});

test('import publishing accepts an administrator-edited sale and original price and validates discount ordering', () => {
  const { resolvePublishPrices } = require('../api/admin/product-imports');
  const draft = { suggested_price: 15000 };
  assert.deepEqual(resolvePublishPrices(draft, { sale_price: '12000', old_price: '20000' }, false, 0), { price: 12000, old_price: 20000 });
  assert.deepEqual(resolvePublishPrices(draft, { sale_price: '15000', old_price: '' }, false, 0), { price: 15000, old_price: 0 });
  assert.throws(() => resolvePublishPrices(draft, { sale_price: '20000', old_price: '15000' }, false, 0), /original price that is higher/);
  assert.throws(() => resolvePublishPrices(draft, { sale_price: '0', old_price: '' }, false, 0), /valid sale price/);
  assert.throws(() => resolvePublishPrices(draft, { sale_price: '12000', old_price: '20000' }, true, 0), /selectable option prices/);
  assert.deepEqual(resolvePublishPrices(draft, {}, false, 22000), { price: 15000, old_price: 22000 });
});

test('supplier review cards expose editable new and old prices before manual publish', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'admin.html'), 'utf8');
  assert.match(html, /data-import-sale-price/);
  assert.match(html, /data-import-old-price/);
  assert.ok(html.includes('New selling price (NGN)'));
  assert.ok(html.includes('Old price before discount (NGN)'));
  assert.ok(html.includes('pricePayload.sale_price=saleField.value'));
  assert.ok(html.includes('payload.sale_price=saleField.value'));
});
