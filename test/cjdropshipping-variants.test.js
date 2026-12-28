'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  parseCjVariantAttributes,
  optionValues,
  stripVariantOptionLines
} = require('../lib/suppliers/cjdropshipping-variants');

const description = '<p><b>Product information:</b><br/>Color: red, black, khaki, Army Green, dark blue, gray<br/> Size: S,M,L,XL,XXL,XXL,XXXXL,5XL<br/> Version: Loose</p>';

test('CJ parser extracts distinct colour and size values from product information', () => {
  assert.deepEqual(optionValues(description, 'Color'), ['red', 'black', 'khaki', 'Army Green', 'dark blue', 'gray']);
  assert.deepEqual(optionValues(description, 'Size'), ['S', 'M', 'L', 'XL', 'XXL', 'XXXXL', '5XL']);
});

test('CJ parser separates compound variant labels into selectable colour and size attributes', () => {
  assert.deepEqual(parseCjVariantAttributes({ variantNameEn: 'Army Green-XXL' }, description), {
    Color: 'Army Green', Size: 'XXL'
  });
  assert.deepEqual(parseCjVariantAttributes({ variantNameEn: 'Dark Blue / 5XL' }, description), {
    Color: 'Dark Blue', Size: '5XL'
  });
  assert.deepEqual(parseCjVariantAttributes({ variantKey: { Colour: 'Red', Size: 'M' } }, description), {
    Color: 'Red', Size: 'M'
  });
  assert.deepEqual(parseCjVariantAttributes({ variantKey: '{"Color":"Red","Size":"M"}' }, description), {
    Color: 'Red', Size: 'M'
  });
});

test('CJ parser recognizes a standard size only when the supplier variant label contains it', () => {
  assert.deepEqual(parseCjVariantAttributes({ variantNameEn: 'Khaki-XS' }, description), {
    Color: 'Khaki', Size: 'XS'
  });
  assert.deepEqual(parseCjVariantAttributes({ variantNameEn: 'Red-XXXL' }, description), {
    Color: 'Red', Size: 'XXXL'
  });
});

test('CJ parser does not guess values outside the supplier description', () => {
  assert.deepEqual(parseCjVariantAttributes({ variantNameEn: 'Purple-9XL' }, description), {});
});

test('variant description cleanup removes only duplicated colour and size lines', () => {
  const cleaned = stripVariantOptionLines(description, true);
  assert.doesNotMatch(cleaned, /Color:\s*red/i);
  assert.doesNotMatch(cleaned, /Size:\s*S,M/i);
  assert.match(cleaned, /Version: Loose/);
  assert.match(stripVariantOptionLines(description, false), /Color:\s*red/i);
});

test('CJ import stores real brand metadata only and uses structured attributes', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const importer = fs.readFileSync(path.join(__dirname, '..', 'api/admin/cjdropshipping/import.js'), 'utf8');
  assert.match(importer, /brand:String\(product\.brandName\|\|product\.brand\|\|''\)/);
  assert.doesNotMatch(importer, /brand:String\(product\.supplierName/);
  assert.match(importer, /parseCjVariantAttributes\(item,product\.description\)/);
});

test('AliExpress imports preserve an explicit product brand when the supplier provides one', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const importer = fs.readFileSync(path.join(__dirname, '..', 'api/admin/aliexpress/import.js'), 'utf8');
  assert.match(importer, /brand:String\(product\.brand\|\|product\.brandName\|\|''\)/);
  assert.match(importer, /brand:record\.brand/);
});

test('published vest has an admin-only live CJ variant refresh with verified stock and 50 percent item markup', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const endpoint = fs.readFileSync(path.join(__dirname, '..', 'api/admin/cjdropshipping/sync-variants.js'), 'utf8');
  const admin = fs.readFileSync(path.join(__dirname, '..', 'admin.html'), 'utf8');
  assert.match(endpoint, /requireAdmin/);
  assert.match(endpoint, /verifiedInventoryForVariant/);
  assert.match(endpoint, /sourceCost \* exchangeRate \* 1\.5/);
  assert.match(endpoint, /TARGET_SLUG/);
  assert.match(endpoint, /stock, active: true, sort_order: index/);
  assert.match(endpoint, /old_price: oldPrice > price \? oldPrice : 0/);
  assert.match(endpoint, /original_source_cost: originalSourceCost/);
  assert.match(endpoint, /in_stock_variants/);
  assert.match(endpoint, /draftVariants\.push/);
  assert.match(endpoint, /source_stock: productUpdate\.stock/);
  assert.match(admin, /result\.in_stock_variants/);
  assert.match(admin, /data-refresh-cj-variants/);
  assert.match(admin, /sync-variants/);
});

test('storefront hides supplier colour and size lines only after real variant groups exist', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  assert.match(html, /function productDescriptionForDisplay/);
  assert.match(html, /productDescriptionForDisplay\(p\.description,p\)/);
  assert.ok(html.includes('hasColor&&/^\\s*colou?r\\s*:/i'));
  assert.ok(html.includes('hasSize&&/^\\s*size\\s*:/i'));
});


test('CJ import captures only explicit original supplier prices and keeps current price separate', () => {
  const { originalSupplierPrice } = require('../api/admin/cjdropshipping/import');
  assert.equal(originalSupplierPrice({ variantSellPrice: '8.50', variantOriginalPrice: '15.00' }), 15);
  assert.equal(originalSupplierPrice({ originalPrice: 12, sellPrice: 8 }), 12);
  assert.equal(originalSupplierPrice({ variantSellPrice: 8, sellPrice: 9 }), 0);
});

test('CJ live variant refresh calculates old price only from a genuine original supplier price', () => {
  const { originalSupplierPrice } = require('../api/admin/cjdropshipping/sync-variants');
  const current = 8, exchangeRate = 1500;
  const original = originalSupplierPrice({ variantSellPrice: 8, variantOriginalPrice: 12 });
  assert.equal(Math.ceil(original * exchangeRate * 1.5), 27000);
  assert.equal(originalSupplierPrice({ variantSellPrice: 8 }), 0);
  assert.equal(original > current, true);
});

test('Railway API router exposes the live CJ variant refresh endpoint', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const server = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
  assert.match(server, /['"]\/api\/admin\/cjdropshipping\/sync-variants['"]\s*:\s*['"]\.\/api\/admin\/cjdropshipping\/sync-variants\.js['"]/);
});
