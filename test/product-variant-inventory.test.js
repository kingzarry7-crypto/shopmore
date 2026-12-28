const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');


test('variant option taps keep the existing product view mounted while refreshing selected variant details', () => {
  const html = read('index.html');
  // Existing product views still stay mounted on variant taps; only the
  // server-rendered SEO fallback is exempt from being replaced before data arrives.
  assert.match(html, /if\(isAsyncRoute&&\(!productDataReady\|\|showShopSkeleton\)&&!preserveServerProductFallback&&\(route\.route!=="product"\|\|routeChanged\|\|!currentView\|\|!currentView\.querySelector\("\[data-variant-picker\]"\)\)\)/);
  assert.match(html, /picked\[id\]=Object\.assign\(\{\},picked\[id\]\|\|\{qty:1\},\{variantId:match\.id,attributes:Object\.assign\(\{\},match\.attributes\|\|\{\}\)\}\);toast\([\s\S]*?render\(true\)/);
});

test('variant schema keeps prices and stock per exact product combination', () => {
  const sql = read('supabase/migrations/20261117010000_product_variant_inventory.sql');
  assert.match(sql, /create table if not exists public\.product_variants/i);
  assert.match(sql, /product_id text not null references public\.products/i);
  assert.match(sql, /attributes jsonb not null/i);
  assert.match(sql, /price numeric\(12,2\) not null check \(price > 0\)/i);
  assert.match(sql, /stock integer not null default 0 check \(stock >= 0\)/i);
  assert.match(sql, /alter table public\.product_variants enable row level security/i);
  assert.match(sql, /grant all on table public\.product_variants to service_role/i);
  assert.match(sql, /variant_inventory_adjustments/i);
});

test('variant schema includes the original-price field requested by the storefront product API', () => {
  const migration = read('supabase/migrations/20261204100000_product_variant_old_price.sql');
  const source = read('api/products.js');
  assert.match(migration, /add column if not exists old_price numeric\(12,2\) not null default 0/i);
  assert.match(migration, /end \$\$;/i);
  assert.doesNotMatch(migration, /end; \$;/i);
  assert.match(source, /product_variants\?select=id,product_id,sku,attributes,price,stock,old_price/i);
});

test('variant stock reservation and release are atomic and preserve legacy products', () => {
  const sql = read('supabase/migrations/20261117010000_product_variant_inventory.sql');
  assert.match(sql, /select \* into v_order from public\.orders where id = p_order_id for update/i);
  assert.match(sql, /update public\.product_variants[\s\S]*?set stock = pv.stock - v_item\.quantity/i);
  assert.match(sql, /pv\.stock >= v_item\.quantity/i);
  assert.match(sql, /update public\.products[\s\S]*?stock = stock - v_item\.quantity/i);
  assert.match(sql, /update public\.product_variants[\s\S]*?stock = stock \+ v_item\.quantity/i);
  assert.match(sql, /update public\.products[\s\S]*?stock = stock \+ v_item\.quantity/i);
});

test('storefront API returns variant availability flags with authoritative prices and stock', () => {
  const source = read('api/products.js');
  assert.match(source, /product_variants\?select=id,product_id,sku,attributes,price,stock/i);
  assert.match(source, /product\.variants=byProduct\.get\(product\.id\)\|\|\[\]/i);
  assert.doesNotMatch(source, /product_variants\?[^']*active=eq\.true/i);
});

test('checkout prevalidates catalog variants and the atomic database transaction rechecks locked stock', () => {
  const source = read('api/orders.js');
  const migration = read('supabase/migrations/20261202210000_atomic_order_creation.sql');
  assert.match(source, /select=id,title,category,price,stock,seller_id/);
  assert.match(source, /active=eq\.true&select=id,title,category,price,stock,seller_id/);
  assert.match(source, /variantsByProduct\.get\(String\(p\.id\)\)/);
  assert.match(source, /variantMap\.get\(variantId\)/);
  assert.match(source, /variant\.active\s*===\s*false/);
  assert.match(source, /Choose an available option for/);
  assert.match(source, /qty\s*>\s*Number\(variant\.stock\s*\|\|\s*0\)/);
  assert.match(source, /variant_id:\s*variant\s*\?\s*String\(variant\.id\)\s*:\s*null/);
  assert.doesNotMatch(source, /variant_label:\s*x\.variant_label/);
  assert.match(migration, /seller_id is null/i);
  assert.match(migration, /product_variants[\s\S]*?for update/i);
  assert.match(migration, /Choose an available option for/);
  assert.match(migration, /reserve_order_stock/);
});

test('admin saves variant combinations and audits changes to existing variant stock', () => {
  const source = read('api/admin/products.js');
  assert.match(source, /normalizeVariants/);
  assert.match(source, /incomingVariants/);
  assert.match(source, /adjust_product_variant_inventory/);
  assert.match(source, /variantStockReason\.length<3/);
});

test('customer and admin interfaces expose exact variants and sold-out states', () => {
  const storefront = read('index.html');
  const admin = read('admin.html');
  assert.match(storefront, /data-variant-select/);
  assert.doesNotMatch(storefront, /CANCELLED/);
  assert.match(storefront, /data-variant-attribute-select/);
  assert.match(storefront, /data-variant-attribute-name/);
  assert.doesNotMatch(storefront.slice(storefront.indexOf('function variantAttributeControls'), storefront.indexOf('function money(n)')), /soldOutOptions|shopmore-variant-availability|<button/);
  assert.match(storefront, /values:groups\[name\]\.sort\(function\(a,b\)\{return valueSort\(name,a,b\)\}\)/);
  assert.match(storefront, /shopmore-variant-group field/);
  assert.match(storefront, /data-opt-select/);
  assert.match(storefront, /variantId:x\.variantId/);
  assert.match(storefront, /That exact option is sold out/);
  assert.match(admin, /id="variant-editor-rows"/);
  assert.match(admin, /data-variant-key/);
  assert.match(admin, /data-variant-value/);
  assert.match(admin, /data-variant-price/);
  assert.match(admin, /data-variant-stock/);
  assert.match(admin, /function readVariantEditor/);
  assert.match(admin, /renderVariantEditor\(p\.variants\|\|\[\]\)/);
  assert.doesNotMatch(admin, /Options \| Price \| Stock \| active\/inactive/);
  assert.match(admin, /SOLD OUT/);
  assert.match(admin, /variant_stock_reason/);
  assert.match(admin, /data-variant-active/);
  assert.match(admin, /active:row\.querySelector\('\[data-variant-active\]'\)\.value==='true'/);
  assert.match(admin, /v\.active===false\?'INACTIVE'/);
});
