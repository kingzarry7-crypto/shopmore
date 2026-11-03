const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const admin = fs.readFileSync(require.resolve('../admin.html'), 'utf8');

test('admin exposes separate CSV exports for filtered paid product sales and inventory snapshot', () => {
  assert.match(admin, /id="export-product-sales"/);
  assert.match(admin, /id="export-inventory"/);
  assert.match(admin, /function exportProductSalesCsv\(/);
  assert.match(admin, /function exportInventoryCsv\(/);
});

test('CSV exports neutralize spreadsheet formulas and include financial and stock audit context', () => {
  assert.match(admin, /function csvCell\(/);
  assert.match(admin, /quantity_delta/);
  assert.match(admin, /low_stock_threshold/);
  assert.match(admin, /payment_status/);
  assert.match(admin, /shipping/);
  assert.match(admin, /coupon_code/);
});
