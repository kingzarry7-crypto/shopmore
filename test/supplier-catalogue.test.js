const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');

const migration = read('supabase/migrations/20261206141321_supplier_catalogue_wholesale_pricing.sql');
const retailMigration = read('supabase/migrations/20261208120000_supplier_retail_storefront_publishing.sql');
const autoPublishMigration = read('supabase/migrations/20261208000200_supplier_auto_publish_admin_controls.sql');
const imageMigration = read('supabase/migrations/20261206203858_supplier_product_image_uploads.sql');
const supplierApi = read('api/supplier/listings.js');
const adminApi = read('api/admin/supplier-listings.js');
const supplierPage = read('supplier-listings.html');
const adminPage = read('admin.html');
const server = read('server.js');
const cloudflareBuild = read('scripts/build-cloudflare.js');

test('supplier catalogues and wholesale tiers are private tables, isolated from retail products', () => {
  assert.match(migration, /create table if not exists public\.supplier_product_listings/);
  assert.match(migration, /create table if not exists public\.supplier_wholesale_price_tiers/);
  assert.match(migration, /create table if not exists public\.supplier_product_listing_events/);
  assert.doesNotMatch(migration, /public\.products/i);
  assert.match(migration, /alter table public\.supplier_product_listings enable row level security/);
  assert.match(migration, /revoke all on public\.supplier_product_listings[\s\S]*from public, anon, authenticated/i);
  assert.match(migration, /grant all on public\.supplier_product_listings[\s\S]*to service_role/i);
});

test('supplier draft API requires an authenticated supplier account and scopes reads to its owner', () => {
  assert.match(supplierApi, /requireUser\(req, res\)/);
  assert.match(supplierApi, /seller_accounts\?user_id=eq\./);
  assert.match(supplierApi, /supplier_id=eq\./);
  assert.match(supplierApi, /p_supplier_id: session\.user\.id/);
  assert.match(supplierApi, /p_listing_id: listingId \|\| null/);
  assert.match(migration, /where id = p_listing_id and supplier_id = p_supplier_id/);
});

test('drafts can be saved before approval but submission requires verified and active subscription', () => {
  assert.match(supplierApi, /action === 'submit' && !isCurrentlyEligible\(account\)/);
  assert.match(supplierApi, /You can save private drafts meanwhile/);
  assert.match(migration, /v_supplier\.verification_status <> 'verified'/);
  assert.match(migration, /v_supplier\.seller_status <> 'active'/);
  assert.match(migration, /v_supplier\.subscription_status <> 'active'/);
  assert.match(migration, /v_supplier\.current_period_end <= now\(\)/);
  assert.match(migration, /available quantity must cover the minimum order quantity/i);
});

test('wholesale tiers require MOQ-first, increasing quantities and non-increasing unit prices', () => {
  assert.match(supplierApi, /The first tier must start at the minimum order quantity/);
  assert.match(supplierApi, /Wholesale quantities must increase/);
  assert.match(supplierApi, /A higher quantity tier cannot have a higher unit price/);
  assert.match(migration, /v_qty <> p_minimum_order_quantity/);
  assert.match(migration, /v_qty <= v_previous_qty/);
  assert.match(migration, /v_price > v_previous_price/);
  assert.match(migration, /between 1 and 10 wholesale price tiers/i);
});

test('supplier listing editing is restricted to private drafts and actionable rejections', () => {
  assert.match(autoPublishMigration, /v_listing\.status not in \('draft','rejected','needs_information','suspended'\)/);
  assert.match(supplierPage, /Save private draft/);
  assert.match(supplierPage, /Publish product/);
});

test('admin product moderation is authenticated, role-checked, serialized and audited', () => {
  assert.match(adminApi, /requireAdmin\(req, res\)/);
  assert.ok(adminApi.indexOf('requireAdmin(req, res)') < adminApi.indexOf("if (req.method === 'GET')"));
  assert.match(autoPublishMigration, /where id=p_admin_id and role='admin'/);
  assert.match(autoPublishMigration, /where id=p_listing_id for update/i);
  assert.match(autoPublishMigration, /insert into public\.supplier_product_listing_events/i);
  assert.match(autoPublishMigration, /revoke all on function public\.admin_review_supplier_product_listing/i);
  assert.match(autoPublishMigration, /to service_role/i);
  assert.match(adminApi, /limit=1000/);
});

test('admin approval requires the supplier to remain verified with a current subscription', () => {
  assert.match(autoPublishMigration, /v_listing\.status<>'under_review'/);
  assert.match(autoPublishMigration, /v_supplier\.verification_status<>'verified'/);
  assert.match(autoPublishMigration, /v_supplier\.subscription_status<>'active'/);
  assert.match(autoPublishMigration, /v_supplier\.current_period_end<=now\(\)/);
});

test('supplier page and APIs are registered in Node and Cloudflare without exposing private admin files', () => {
  assert.match(server, /'\/api\/supplier\/listings': '\.\/api\/supplier\/listings\.js'/);
  assert.match(server, /'\/api\/admin\/supplier-listings': '\.\/api\/admin\/supplier-listings\.js'/);
  assert.match(server, /'supplier-listings\.html'/);
  assert.match(cloudflareBuild, /supplier-listings\.html/);
  assert.match(server, /supplier-listings\.html/);
  assert.match(cloudflareBuild, /forbidden of \['admin\.html'/);
});

test('admin workspace includes the supplier product review queue and decision actions', () => {
  assert.match(adminPage, /supplier product moderation/i);
  assert.match(adminPage, /loadSupplierListings/);
  assert.match(adminPage, /data-supplier-listing-action/);
  assert.match(adminPage, /Approve listing/);
});

test('approved supplier retail listings sync into the homepage and checkout validates seller ownership', () => {
  assert.doesNotMatch(read('api/products.js'), /seller_id=is\.null/);
  assert.doesNotMatch(read('api/orders.js'), /seller_id=is\.null/);
  assert.match(retailMigration, /sync_supplier_listing_to_storefront/);
  assert.match(retailMigration, /v_listing\.status='approved'/);
  assert.match(retailMigration, /v_listing\.retail_price[\s\S]*?into public\.products/);
  assert.match(retailMigration, /sync_supplier_listing_stock_from_storefront/);
  assert.match(read('api/products.js'), /supplier_product_listings\?select=id,supplier_id,status,retail_price/);
  assert.match(read('api/products.js'), /supplier.verification_status==='verified'/);
  assert.match(read('api/products.js'), /supplier.subscription_status==='active'/);
});

test('supplier listing page makes no payment calls and its inline JavaScript parses', () => {
  assert.doesNotMatch(supplierApi + supplierPage, /api\.flutterwave\.com|api\.paystack\.co|FLW_SECRET_KEY|PAYSTACK_SECRET_KEY|payment_link|checkout_url/i);
  const scripts = [...supplierPage.matchAll(/<script>([\s\S]*?)<\/script>/g)];
  assert.equal(scripts.length, 1);
  assert.doesNotThrow(() => new vm.Script(scripts[0][1]));
});

test('supplier product images upload from device with previews and owner-scoped storage access', () => {
  assert.ok(supplierPage.includes('accept="image/jpeg,image/png,image/webp,image/avif"'));
  assert.ok(supplierPage.includes('id="additional-image-files"'));
  assert.ok(supplierPage.includes('multiple><div id="additional-images-preview"'));
  assert.ok(supplierPage.includes('MAX_ADDITIONAL_IMAGES=8'));
  assert.ok(supplierPage.includes('MAX_IMAGE_BYTES=5*1024*1024'));
  assert.ok(supplierPage.includes('URL.createObjectURL'));
  assert.ok(supplierPage.includes('data-remove-main'));
  assert.ok(supplierPage.includes('data-remove-additional'));
  assert.ok(supplierPage.includes('client.storage.from(IMAGE_BUCKET).upload'));
  assert.ok(supplierPage.includes('getPublicUrl(path)'));
  assert.ok(supplierPage.includes("return 'suppliers/'+session.user.id+'/'+id+'.'"));
  assert.ok(imageMigration.includes('create policy supplier_product_images_insert'));
  assert.ok(imageMigration.includes("bucket_id = 'product-images'"));
  assert.ok(imageMigration.includes('(storage.foldername(name))[2] = (select auth.uid())::text'));
  assert.ok(imageMigration.includes('create or replace function private.is_shopmore_supplier()'));
  assert.ok(imageMigration.includes('private.is_shopmore_supplier()'));
  assert.ok(imageMigration.includes('between 1 and 5242880'));
  assert.ok(imageMigration.includes('image/webp'));
  assert.ok(imageMigration.includes('create policy supplier_product_images_delete'));
});

test('supplier retail price is separate from wholesale tiers and approval syncs a seller-owned retail product', () => {
  assert.match(supplierPage, /id=\"retail-price\"/);
  assert.match(supplierApi, /p_retail_price: retailPrice/);
  assert.match(supplierApi, /save_supplier_product_listing_with_retail_price/);
  assert.match(retailMigration, /add column if not exists retail_price/);
  assert.match(retailMigration, /after insert or update of status,retail_price/);
  assert.match(retailMigration, /v_listing.retail_price/);
  assert.match(retailMigration, /v_listing.supplier_id/);
  assert.match(retailMigration, /save_supplier_product_listing_with_retail_price/);
  assert.match(supplierPage, /Approved supplier products appear in the ShopMore homepage and wholesale marketplace/);
});


test('supplier product form locks the first wholesale tier to MOQ and validates tiers before uploads', () => {
  assert.match(supplierPage, /function refreshTierControls\(\)/);
  assert.match(supplierPage, /quantity\.readOnly=index===0/);
  assert.match(supplierPage, /minimum_quantity:index===0\?minimum/);
  assert.match(supplierPage, /function validateTiersBeforeSave\(minimum\)/);
  assert.match(supplierPage, /const priceTiers=validateTiersBeforeSave\(min\)/);
  assert.match(supplierPage, /Each additional price tier must have a quantity greater than the previous tier/);
});


test('eligible supplier submissions enter admin review before appearing in retail and wholesale catalogues', () => {
  const b2bCatalogue = read('api/b2b/catalogue.js');
  assert.match(autoPublishMigration, /then 'approved' else 'draft'/);
  assert.match(b2bCatalogue, /status=eq\.approved/);
  assert.match(supplierApi, /public_catalogue_enabled: result\.status === 'approved'/);
  assert.match(supplierPage, /Publish product/);
  assert.match(supplierPage, /Admin approval publishes it to the homepage/);
});

test('admin supplier workspace lists every supplier profile and every product with uploader details', () => {
  assert.match(adminApi, /business_address,contact_phone,cac_registration_number/);
  assert.match(adminApi, /profiles\?select=id,email,phone,full_name,avatar_url/);
  assert.match(adminApi, /suppliers: \[\.\.\.supplierMap\.values\(\)\]/);
  assert.match(adminApi, /listings: listings\.map/);
  assert.match(adminPage, /supplier-profile-directory/);
  assert.match(adminPage, /Account phone/);
  assert.match(adminPage, /Products uploaded/);
});

test('admin can unpublish supplier listings and automatically message the supplier inbox', () => {
  assert.match(adminApi, /admin_review_supplier_product_listing/);
  assert.match(adminApi, /ShopMore admin reviewed/);
  assert.match(adminApi, /rest\/v1\/messages/);
  assert.match(adminApi, /notifyUsers\(\[listing\.supplier_id\]/);
  assert.match(adminPage, /Unpublish & request update/);
  assert.match(adminPage, /Unpublish \/ suspend/);
  assert.match(autoPublishMigration, /v_listing\.status not in \('pending','under_review','approved'\)/);
  assert.match(autoPublishMigration, /v_listing\.status not in \('draft','rejected','needs_information','suspended'\)/);
});


test('supplier product form locks the first wholesale tier to MOQ and validates tiers before uploads', () => {
  assert.match(supplierPage, /function refreshTierControls\(\)/);
  assert.match(supplierPage, /quantity\.readOnly=index===0/);
  assert.match(supplierPage, /minimum_quantity:index===0\?minimum/);
  assert.match(supplierPage, /function validateTiersBeforeSave\(minimum\)/);
  assert.match(supplierPage, /const priceTiers=validateTiersBeforeSave\(min\)/);
  assert.match(supplierPage, /Each additional price tier must have a quantity greater than the previous tier/);
});

test('admin moderation explicitly syncs the retail storefront while preserving the no-price safety gate', () => {
  const approvalSyncMigration = read('supabase/migrations/20261208143000_supplier_approval_storefront_sync.sql');
  assert.match(approvalSyncMigration, /perform public\.sync_supplier_listing_to_storefront\(p_listing_id\)/i);
  assert.match(retailMigration, /v_listing\.retail_price is not null and v_listing\.retail_price>0/i);
  assert.match(retailMigration, /update public\.products set active=false/i);
});


test('supplier add-product starts with category choices while product management shows category filters and image cards', () => {
  const page = read('supplier-listings.html');
  assert.match(page, /id="category-manager"/);
  assert.match(page, /id="start-add-product"/);
  assert.match(page, /id="category-grid"/);
  assert.match(page, /id="products-heading">All your products/);
  assert.match(page, /function renderCategories\(\)/);
  assert.match(page, /function renderProductCards\(\)/);
  assert.match(page, /data-category-filter/);
  assert.match(page, /row\.image_url[\s\S]*loading="lazy"/);
  assert.match(page, /id="show-all-products"/);
  assert.match(page, /id="listing-form" class="panel hidden"/);
  assert.match(page, /id="category"[^>]*required/);
  assert.match(page, /if\(new URLSearchParams\(window\.location\.search\)\.get\('add'\)==='1'\)\{\$\('start-add-product'\)\.click\(\)\}/);
});


test('supplier workspace provides a direct ShopMore store link and manage account opens account management mode', () => {
  const productsPage = read('supplier-listings.html');
  const dashboardPage = read('seller-dashboard.html');
  const settingsPage = read('seller-settings.html');
  assert.match(productsPage, /href="\/"[^>]*>← ShopMore store/);
  assert.match(dashboardPage, /href="\/supplier-application\.html\?manage=1">Manage account/);
  assert.match(dashboardPage, /href="\/">ShopMore store/);
  assert.match(settingsPage, /href="\/">ShopMore store/);
  assert.match(settingsPage, /href="\/">Return to ShopMore/);
});
