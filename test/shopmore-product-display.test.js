'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const {
  mapShopMoreCategory,
  SHOPMORE_CATEGORIES
} = require('../lib/suppliers/shopmore-categories');
const {
  parseJumiaProductHtml
} = require('../lib/suppliers/jumia-parser');

const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');

test('supplier categories map to the exact existing ShopMore category names', () => {
  assert.deepEqual(SHOPMORE_CATEGORIES, [
    'Fashion', 'Electronics', 'Home', 'Beauty', 'Grocery', 'Sports & Fitness',
    'Phones & Accessories', 'Baby & Kids', 'Toys & Games', 'Automotive',
    'Kitchen & Dining', 'Books & Stationery', 'Health & Personal Care'
  ]);
  assert.equal(mapShopMoreCategory('Electronics', 'Wireless Earbuds'), 'Electronics');
  assert.equal(mapShopMoreCategory('Electrical appliances', 'Electric kettle'), 'Electronics');
  assert.equal(mapShopMoreCategory('Accessories', 'Phone charger'), 'Phones & Accessories');
  assert.equal(mapShopMoreCategory('Fashion accessories', 'Handbag'), 'Fashion');
  assert.equal(mapShopMoreCategory('Audio accessories', 'Bluetooth headset'), 'Electronics');
  assert.equal(mapShopMoreCategory('', 'Wireless earbuds Bluetooth 5.0'), 'Electronics');
  assert.equal(mapShopMoreCategory('Kitchen & Dining', 'Plate set'), 'Kitchen & Dining');
});

test('CJ catalogue HTML descriptions become plain text and embedded photos join the product gallery', () => {
  const admin = read('admin.html');
  assert.match(admin, /function extractCJDescriptionAndImages\(description\)/);
  assert.match(admin, /new DOMParser\(\)\.parseFromString\(source,'text\/html'\)/);
  assert.match(admin, /doc\.querySelectorAll\('img'\)/);
  assert.match(admin, /descriptionData\.images/);
  assert.match(admin, /descriptionData\.text/);
  assert.match(admin, /doc\.querySelectorAll\('script,style,iframe,object,embed'\)/);
  assert.match(admin, /escapeHtml\(descriptionData\.text\)/);
});

test('Jumia descriptions contribute their embedded product photos to the main gallery, not description markup', () => {
  const html = '<script type="application/ld+json">' + JSON.stringify({
    '@type': 'Product',
    name: 'Bluetooth Earbuds',
    description: '<p>Bluetooth protocol 5.0</p><p>Sound channel: stereo</p><img src="https://ng.jumia.is/unsafe/earbuds-side.jpg"><img data-src="https://ng.jumia.is/unsafe/earbuds-case.jpg">',
    category: 'Electronics',
    image: 'https://ng.jumia.is/unsafe/earbuds-main.jpg',
    offers: {
      price: '15000',
      originalPrice: '30000',
      priceCurrency: 'NGN',
      availability: 'https://schema.org/InStock'
    }
  }) + '</script>';
  const result = parseJumiaProductHtml(html, 'https://www.jumia.com.ng/bluetooth-earbuds-123.html');
  assert.equal(result.category, 'Electronics');
  assert.equal(result.description, 'Bluetooth protocol 5.0 Sound channel: stereo');
  assert.equal(result.images.length, 3);
  assert.deepEqual(result.images, [
    'https://ng.jumia.is/unsafe/earbuds-main.jpg',
    'https://ng.jumia.is/unsafe/earbuds-side.jpg',
    'https://ng.jumia.is/unsafe/earbuds-case.jpg'
  ]);
  assert.equal(result.original_price, 30000);
  assert.equal(result.price, 15000);
});

test('Jumia parser does not invent an original price when the listing has none', () => {
  const html = '<script type="application/ld+json">' + JSON.stringify({
    '@type': 'Product',
    name: 'Plain Lamp',
    description: 'Desk lamp',
    offers: { price: '8500', priceCurrency: 'NGN' }
  }) + '</script>';
  const result = parseJumiaProductHtml(html, 'https://www.jumia.com.ng/plain-lamp-123.html');
  assert.equal(result.original_price, null);
});

test('ShopMore applies its existing 50 percent markup to current and genuine original supplier prices', () => {
  const { calculateImportedSellingPrices } = require('../api/admin/product-imports');
  const result = calculateImportedSellingPrices(15000, 30000, 1000, 1);
  assert.deepEqual(result, {
    landed_cost: 16000,
    price: 24000,
    old_price: 46500
  });
  assert.equal(calculateImportedSellingPrices(15000, 12000, 1000, 1).old_price, 0);
});

test('Jumia variant publishing preserves per-variant original prices with the 50 percent markup', () => {
  const { normalizeImportedVariants } = require('../api/admin/product-imports');
  const draft = {
    currency: 'NGN', exchange_rate: 1, shipping_cost: 100,
    raw_data: { variants: [{
      sku: 'BLACK', currency: 'NGN', source_cost: 1000,
      original_source_cost: 2000, stock: 4,
      attributes: { Colour: 'Black', Size: 'M' }
    }] }
  };
  const variants = normalizeImportedVariants(draft, 'imported-product');
  assert.equal(variants[0].price, 1650);
  assert.equal(variants[0].old_price, 3150);
});

test('ShopMore moves description images into the product gallery and renders descriptions without img tags', () => {
  const html = read('index.html');
  assert.match(html, /function productDescriptionImageUrls/);
  assert.match(html, /productDescriptionImageUrls\(p\.description\)/);
  assert.match(html, /if\(tag==="IMG"\)[\s\S]*?url\.protocol!=="https:"[\s\S]*?return ""/);
  assert.match(html, /displayOldPrice/);
  assert.match(html, /Number\(v\.old_price\|\|0\)/);
});

test('product colour, size and other variant attributes are tappable and select a real in-stock combination', () => {
  const html = read('index.html');
  assert.match(html, /function variantAttributeGroups/);
  assert.match(html, /function variantAttributeControls/);
  assert.match(html, /data-variant-attribute=/);
  assert.match(html, /data-variant-value=/);
  assert.match(html, /shopmore-variant-swatches/);
  assert.match(html, /shopmore-variant-chips/);
  assert.match(html, /variantMatchesSelection\(v,current\)/);
  assert.match(html, /variantId:match\.id/);
  assert.match(html, /attributes:Object\.assign\(\{\},match\.attributes\|\|\{\}\)/);
  assert.match(html, /That combination is unavailable/);
  assert.match(html, /shopmore-variant-choice:disabled/);
  assert.match(html, /data-variant-select/);
});

test('original variant prices are persisted, returned by the catalogue API and editable in admin', () => {
  const migration = read('supabase/migrations/202612040001_product_variant_old_price.sql');
  const productApi = read('api/products.js');
  const adminApi = read('api/admin/products.js');
  const adminHtml = read('admin.html');
  assert.match(migration, /add column if not exists old_price numeric\(12,2\)/i);
  assert.match(migration, /old_price = 0 or old_price > price/i);
  assert.match(productApi, /price,stock,old_price,low_stock_threshold/);
  assert.match(adminApi, /old_price:oldPrice/);
  assert.match(adminHtml, /data-variant-old-price/);
  assert.match(adminHtml, /old_price:oldPrice/);
});

test('Jumia importer does not publish products and continues to use the canonical draft queue', () => {
  const endpoint = read('api/admin/jumia/import.js');
  const imports = read('api/admin/product-imports.js');
  assert.match(endpoint, /source_original_price: product\.original_price/);
  assert.match(endpoint, /product_import_drafts/);
  assert.match(endpoint, /published: false/);
  assert.match(imports, /old_price: productOldPrice/);
  assert.match(imports, /old_price: oldPrice > price \? oldPrice : 0/);
});
