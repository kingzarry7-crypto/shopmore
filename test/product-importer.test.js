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

test('supplier import migration keeps drafts private and restricts markup to 50 percent', () => {
  const source = fs.readFileSync(path.join(__dirname, '..', 'supabase', 'migrations', '202612030001_product_import_drafts.sql'), 'utf8');
  assert.match(source, /markup_percent numeric\(5,2\) not null default 50 check \(markup_percent = 50\)/);
  assert.match(source, /enable row level security/i);
  assert.match(source, /revoke all on public\.product_import_drafts from anon, authenticated/i);
  assert.match(source, /unique index/i);
});
