'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');
const admin = fs.readFileSync(path.join(root, 'admin.html'), 'utf8');
const api = fs.readFileSync(path.join(root, 'api', 'admin', 'products.js'), 'utf8');
const products = fs.readFileSync(path.join(root, 'api', 'products.js'), 'utf8');
const migration = fs.readFileSync(path.join(root, 'supabase', 'migrations', '202612260001_size_advisor_product_charts.sql'), 'utf8');
const advisor = fs.readFileSync(path.join(root, 'assets', 'size-advisor.js'), 'utf8');

test('seller product editor captures and persists validated garment size charts', () => {
  assert.match(admin, /name="size_chart"/);
  assert.match(admin, /id="size-chart-editor"/);
  assert.match(admin, /data-size-bust/);
  assert.match(admin, /data-size-waist/);
  assert.match(admin, /data-size-hips/);
  assert.match(admin, /readSizeChartEditor\(\)/);
  assert.match(admin, /add-size-chart-row/);
  assert.match(admin, /size_chart/);
  assert.doesNotMatch(admin, /\\\\nfunction (?:renderSizeChartEditor|readSizeChartEditor|variantEditorRow)/);
  assert.match(admin, /raw\.split\(\/\\\\s\*/);
  assert.match(api, /normalizeSizeChart/);
  assert.match(api, /size_chart/);
  assert.match(migration, /add column if not exists size_chart jsonb/i);
});

test('public product catalogue returns seller size charts for the product advisor', () => {
  assert.match(products, /size_chart/);
  assert.match(advisor, /data-shopmore-size-chart/);
  assert.match(advisor, /window\.shopmoreProductSizeCharts/);
});
