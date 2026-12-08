const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');

const endpoint = read('api/admin/supplier-verification.js');
const migration = read('supabase/migrations/20261206141319_supplier_verification_admin_workflow.sql');
const server = read('server.js');
const admin = read('admin.html');

test('supplier verification API requires admin authentication for every method', () => {
  assert.match(endpoint, /requireAdmin\(req, res\)/);
  assert.ok(endpoint.indexOf('requireAdmin(req, res)') < endpoint.indexOf("if (req.method === 'GET')"));
});

test('verification queue exposes only explicitly selected safe supplier fields and is bounded', () => {
  assert.match(endpoint, /verification_status=in\.\(/);
  assert.match(endpoint, /limit=100/);
  assert.match(endpoint, /bank_account_last4/);
  assert.doesNotMatch(endpoint, /bank_account_number|identity_document_url|access_token|service_role_key/i);
});

test('admin decision endpoint validates UUIDs and limits actions and reason length', () => {
  assert.match(endpoint, /UUID_RE/);
  assert.match(endpoint, /start_review.*approve.*reject.*needs_information.*suspend/s);
  assert.match(endpoint, /reason.length < 5/);
  assert.match(endpoint, /reason.length > 500/);
});

test('database review function checks admin role, serializes review and writes an audit event', () => {
  assert.match(migration, /p\.id = p_admin_id and p\.role = 'admin'/);
  assert.match(migration, /for update/i);
  assert.match(migration, /seller_verification_events/);
  assert.match(migration, /insert into public\.seller_verification_events/i);
  assert.match(migration, /revoke all on function public\.admin_review_supplier_verification/i);
  assert.match(migration, /to service_role/i);
});

test('approval activates a seller only when subscription is current; other actions suspend safely', () => {
  assert.match(migration, /v_seller\.subscription_status = 'active'/);
  assert.match(migration, /v_seller\.current_period_end > now\(\)/);
  assert.match(migration, /v_new_seller_status := 'suspended'/);
});

test('admin supplier verification tab and route are registered', () => {
  assert.match(server, /'\/api\/admin\/supplier-verification': '\.\/api\/admin\/supplier-verification\.js'/);
  assert.match(admin, /data-tab="suppliers"/);
  assert.match(admin, /supplierVerificationView/);
  assert.match(admin, /loadSupplierVerification/);
});

test('legacy seller endpoints stay disabled while approved suppliers use the new dashboard', () => {
  assert.match(read('test/seller-marketplace.test.js'), /supplier dashboard is exposed while legacy seller routes remain disabled/);
  assert.match(read('test/seller-marketplace.test.js'), /approved supplier products are exposed to retail catalogue and protected by seller-aware checkout/);
});
