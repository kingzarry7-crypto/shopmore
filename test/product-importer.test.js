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

test('supplier import migration keeps drafts private and restricts markup to 50 percent', () => {
  const source = fs.readFileSync(path.join(__dirname, '..', 'supabase', 'migrations', '202612030001_product_import_drafts.sql'), 'utf8');
  assert.match(source, /markup_percent numeric\(5,2\) not null default 50 check \(markup_percent = 50\)/);
  assert.match(source, /enable row level security/i);
  assert.match(source, /revoke all on public\.product_import_drafts from anon, authenticated/i);
  assert.match(source, /unique index/i);
});
