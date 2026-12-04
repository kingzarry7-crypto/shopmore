'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {
  validateJumiaProductUrl,
  parseJumiaProductHtml,
  parsePrice
} = require('../lib/suppliers/jumia-parser');
const productUrl = 'https://www.jumia.com.ng/sample-wireless-earbuds-123.html';

test('Jumia URL validation accepts secure product links and rejects unsafe destinations', () => {
  assert.equal(validateJumiaProductUrl(productUrl), productUrl);
  assert.throws(() => validateJumiaProductUrl('http://www.jumia.com.ng/item-123.html'), /secure product links/);
  assert.throws(() => validateJumiaProductUrl('https://example.com/item-123.html'), /supported Jumia/);
  assert.throws(() => validateJumiaProductUrl('https://www.jumia.com.ng/category'), /ending in .html/);
  assert.throws(() => validateJumiaProductUrl('https://user:pass@www.jumia.com.ng/item-123.html'), /secure product links/);
});

test('Jumia price parser rejects ranges, text and zero prices', () => {
  assert.equal(parsePrice('₦ 12,500.00'), 12500);
  assert.equal(parsePrice('18.99'), 18.99);
  assert.equal(parsePrice('12.50–15.00'), null);
  assert.equal(parsePrice('from 12.50'), null);
  assert.equal(parsePrice('0'), null);
});

test('Jumia structured product parser preserves images, specs, product variants and verified stock', () => {
  const html = [
    '<script type="application/ld+json">',
    JSON.stringify({
      '@context': 'https://schema.org',
      '@type': 'ProductGroup',
      productID: 'JM-123',
      name: 'Wireless Earbuds',
      description: 'Wireless earbuds with charging case.',
      category: 'Electronics',
      brand: { '@type': 'Brand', name: 'Example' },
      image: ['https://ng.jumia.is/unsafe/example/main.jpg', 'https://ng.jumia.is/unsafe/example/side.jpg'],
      hasVariant: [
        {
          '@type': 'Product', sku: 'BLACK', name: 'Black', color: 'Black',
          offers: { price: '12500', priceCurrency: 'NGN', availability: 'https://schema.org/InStock', inventoryLevel: { value: 4 } }
        },
        {
          '@type': 'Product', sku: 'WHITE', name: 'White', color: 'White',
          offers: { price: '13000', priceCurrency: 'NGN', availability: 'https://schema.org/OutOfStock' }
        }
      ],
      additionalProperty: [{ name: 'Connectivity', value: 'Bluetooth' }]
    }),
    '</script>'
  ].join('');
  const result = parseJumiaProductHtml(html, productUrl);
  assert.equal(result.title, 'Wireless Earbuds');
  assert.equal(result.description, 'Wireless earbuds with charging case.');
  assert.equal(result.category, 'Electronics');
  assert.equal(result.brand, 'Example');
  assert.equal(result.currency, 'NGN');
  assert.equal(result.price, 12500);
  assert.equal(result.stock, 4);
  assert.equal(result.stock_quantity_verified, false);
  assert.equal(result.availability_status, 'in_stock');
  assert.equal(result.images.length, 2);
  assert.equal(result.variants.length, 2);
  assert.equal(result.variants[0].attributes.Color, 'Black');
  assert.equal(result.variants[0].stock, 4);
  assert.equal(result.variants[0].stock_quantity_verified, true);
  assert.equal(result.variants[1].stock, 0);
  assert.equal(result.specifications[0].name, 'Connectivity');
});

test('Jumia product with explicit In Stock but no exact quantity uses a one-unit conservative draft', () => {
  const html = '<script type="application/ld+json">' + JSON.stringify({
    '@type': 'Product',
    name: 'Simple Lamp',
    description: 'Desk lamp.',
    image: 'https://ng.jumia.is/unsafe/lamp.jpg',
    offers: { price: '8500', priceCurrency: 'NGN', availability: 'https://schema.org/InStock' }
  }) + '</script>';
  const result = parseJumiaProductHtml(html, productUrl);
  assert.equal(result.stock, 1);
  assert.equal(result.stock_quantity_verified, false);
  assert.equal(result.availability_status, 'in_stock');
});

test('Jumia parser reads permitted product metadata when JSON-LD is not supplied', () => {
  const html = [
    '<meta property="og:title" content="Canvas Backpack">',
    '<meta property="og:description" content="Everyday canvas backpack.">',
    '<meta property="product:price:amount" content="14500">',
    '<meta property="product:price:currency" content="NGN">',
    '<meta property="product:availability" content="InStock">',
    '<meta property="og:image" content="https://ng.jumia.is/unsafe/bag.jpg">'
  ].join('');
  const result = parseJumiaProductHtml(html, productUrl);
  assert.equal(result.title, 'Canvas Backpack');
  assert.equal(result.description, 'Everyday canvas backpack.');
  assert.equal(result.price, 14500);
  assert.equal(result.currency, 'NGN');
  assert.equal(result.availability_status, 'in_stock');
  assert.equal(result.stock, 1);
  assert.equal(result.images[0], 'https://ng.jumia.is/unsafe/bag.jpg');
});

test('Jumia parser refuses to import products without a single clear price and currency', () => {
  const html = '<script type="application/ld+json">' + JSON.stringify({
    '@type': 'Product',
    name: 'Unpriced item',
    offers: { price: '12.50 - 15.00', priceCurrency: 'USD' }
  }) + '</script>';
  assert.throws(() => parseJumiaProductHtml(html, productUrl), /one clear product price and currency/);
});

test('Jumia fetcher respects HTTP denial and does not retry around access controls', async () => {
  const { fetchJumiaProduct } = require('../api/admin/jumia/_client');
  let calls = 0;
  await assert.rejects(
    () => fetchJumiaProduct(productUrl, async () => {
      calls++;
      return { status: 403, ok: false, headers: { get: () => 'text/html' } };
    }),
    /did not allow this product page/
  );
  assert.equal(calls, 1);
});

test('Jumia capture endpoint is admin-only and creates only private review drafts', () => {
  const endpoint = fs.readFileSync(path.join(__dirname, '..', 'api', 'admin', 'jumia', 'import.js'), 'utf8');
  const server = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
  assert.ok(endpoint.indexOf('requireAdmin(req, res)') < endpoint.indexOf("if (req.method !== 'POST')"));
  assert.match(endpoint, /product_import_drafts/);
  assert.match(endpoint, /published: false/);
  assert.match(endpoint, /order_created: false/);
  assert.doesNotMatch(endpoint, /rest\/v1\/products/);
  assert.match(server, /'\/api\/admin\/jumia\/import': '\.\/api\/admin\/jumia\/import\.js'/);
});

test('Jumia admin link queue processes captures and AI edits sequentially and preserves failed links', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'admin.html'), 'utf8');
  assert.match(html, /id="jumia-import-form"/);
  assert.match(html, /for\(let index=0;index<urls\.length;index\+\+\)/);
  assert.match(html, /await api\('\/api\/admin\/jumia\/import'/);
  assert.match(html, /await api\('\/api\/admin\/product-imports\/enrich'/);
  assert.match(html, /failed\.join\('\\n'\)/);
  assert.match(html, /one Jumia country\/currency per run/);
  assert.match(html, /item\.raw_data&&item\.raw_data\.source_provider==='jumia'\?'Jumia':item\.supplier/);
});

test('Jumia approval revalidation requires current stock and refreshes changed price and media', async () => {
  const { revalidateSupplierDraft, snapshotChanged } = require('../api/admin/_supplier-draft-revalidation');
  const draft = {
    supplier: 'other', currency: 'NGN', exchange_rate: 1,
    source_cost: 100, shipping_cost: 0, source_stock: 1,
    landed_cost: 100, suggested_price: 150,
    raw_data: {
      source_provider: 'jumia', source_url: productUrl,
      availability_status: 'in_stock', stock_quantity_verified: false,
      images: ['https://ng.jumia.is/unsafe/old.jpg'], variants: []
    }
  };
  const next = await revalidateSupplierDraft(draft, {
    jumiaProduct: async () => ({
      title: 'Updated Lamp', price: 120, currency: 'NGN',
      availability_status: 'in_stock', stock: 3, stock_quantity_verified: true,
      images: ['https://ng.jumia.is/unsafe/new.jpg'], variants: [], specifications: []
    })
  });
  assert.equal(next.source_cost, 120);
  assert.equal(next.source_stock, 3);
  assert.equal(next.suggested_price, 180);
  assert.equal(next.raw_data.source_title, 'Updated Lamp');
  assert.equal(snapshotChanged(draft, next), true);

  await assert.rejects(
    () => revalidateSupplierDraft(draft, {
      jumiaProduct: async () => ({ price: 120, currency: 'NGN', availability_status: 'unknown', stock: 0 })
    }),
    error => error.status === 409 && /did not confirm/.test(error.message)
  );

  await assert.rejects(
    () => revalidateSupplierDraft(draft, {
      jumiaProduct: async () => ({
        price: 120, currency: 'NGN', availability_status: 'in_stock',
        stock: 0, stock_quantity_verified: true
      })
    }),
    error => error.status === 409 && /zero available units/.test(error.message)
  );
});

test('Jumia variant publish pricing keeps the 50 percent markup and rejects mixed currencies', () => {
  const { normalizeImportedVariants } = require('../api/admin/product-imports');
  const draft = {
    currency: 'NGN', exchange_rate: 1, shipping_cost: 100,
    raw_data: { variants: [{
      sku: 'BLACK', currency: 'NGN', source_cost: 1000, stock: 4,
      attributes: { Colour: 'Black', Size: 'M' }
    }] }
  };
  const rows = normalizeImportedVariants(draft, 'imported-product');
  assert.equal(rows.length, 1);
  assert.equal(rows[0].price, 1500);
  assert.equal(rows[0].stock, 4);
  assert.equal(rows[0].active, true);
  assert.throws(() => normalizeImportedVariants({
    ...draft,
    raw_data: { variants: [{ currency: 'USD', source_cost: 10, stock: 2, attributes: { Color: 'Black' } }] }
  }, 'imported-product'), /different currencies/);
});
