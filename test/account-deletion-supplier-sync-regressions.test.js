const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const read = (relativePath) => fs.readFileSync(path.join(root, relativePath), 'utf8');

test('customer account deletion endpoint authenticates and protects owner, open orders and sellers', () => {
  const api = read('api/account.js');
  assert.match(api, /requireUser\(req, res\)/);
  assert.match(api, /isConfiguredAdmin\(session\.user\.email\)/);
  assert.match(api, /status=in\.\(pending,paid,processing,shipped\)/);
  assert.match(api, /seller_accounts\?user_id=eq\./);
  assert.match(api, /rpc\/delete_shopmore_customer_account/);
});

test('customer deletion migration retains audit history and restricts destructive RPC to service role', () => {
  const sql = read('supabase/migrations/20261202160000_customer_account_deletion.sql');
  assert.match(sql, /orders_user_id_fkey[\s\S]*on delete set null/i);
  assert.match(sql, /discount_redemptions_user_id_fkey[\s\S]*on delete set null/i);
  assert.match(sql, /update public\.orders[\s\S]*set user_id = null/i);
  assert.match(sql, /delete from auth\.users where id = p_user_id/i);
  assert.match(sql, /raise exception 'SELLER_ACCOUNT_REQUIRES_SUPPORT'/i);
  assert.match(sql, /raise exception 'OPEN_ORDERS'/i);
  assert.match(sql, /revoke all on function private\.delete_shopmore_customer_account\(uuid\) from public, anon, authenticated/i);
  assert.match(sql, /grant execute on function private\.delete_shopmore_customer_account\(uuid\) to service_role/i);
  assert.match(sql, /grant execute on function public\.delete_shopmore_customer_account\(uuid\) to service_role/i);
});

test('supplier listing changes are wired to storefront synchronization', () => {
  const sql = read('supabase/migrations/20261208120000_supplier_retail_storefront_publishing.sql');
  assert.match(sql, /create or replace function public\.trigger_sync_supplier_listing_to_storefront\(\)/i);
  assert.match(sql, /after insert or update of status,retail_price,title,description,category,brand,image_url,images,available_quantity[\s\S]*on public\.supplier_product_listings/i);
  assert.match(sql, /perform public\.sync_supplier_listing_to_storefront\(new\.id\)/i);
});

test('supplier eligibility and storefront stock changes have synchronization triggers', () => {
  const sql = read('supabase/migrations/20261208120000_supplier_retail_storefront_publishing.sql');
  assert.match(sql, /create or replace function public\.trigger_sync_supplier_products_for_account\(\)/i);
  assert.match(sql, /after update of verification_status,seller_status,subscription_status,current_period_end[\s\S]*on public\.seller_accounts/i);
  assert.match(sql, /create or replace function public\.sync_supplier_listing_stock_from_storefront\(\)/i);
  assert.match(sql, /after update of stock on public\.products/i);
  assert.match(sql, /and available_quantity is distinct from new\.stock/i);
});

test('supplier storefront publication requires approved listing and active verified supplier', () => {
  const sql = read('supabase/migrations/20261208120000_supplier_retail_storefront_publishing.sql');
  assert.match(sql, /v_listing\.status='approved'/i);
  assert.match(sql, /v_supplier\.verification_status='verified'/i);
  assert.match(sql, /v_supplier\.seller_status='active'/i);
  assert.match(sql, /v_supplier\.subscription_status='active'/i);
  assert.match(sql, /v_supplier\.current_period_end>now\(\)/i);
  assert.match(sql, /update public\.products set active=false/i);
});

test('account storage cleanup paginates and recursively traverses nested folders', () => {
  const api = read('api/account.js');
  assert.match(api, /const STORAGE_PAGE_SIZE = 100/);
  assert.match(api, /body: JSON\.stringify\(\{ prefix: prefix \? prefix \+ '\/' : '', limit: STORAGE_PAGE_SIZE/);
  assert.match(api, /offset \+= entries\.length/);
  assert.match(api, /entries\.length < STORAGE_PAGE_SIZE/);
  assert.match(api, /entry\.id === null && entry\.metadata === null/);
  assert.doesNotMatch(api, /entry\.id === null \|\| entry\.metadata === null/);
  assert.match(api, /Unexpected storage object name/);
  assert.match(api, /await walk\(prefix \? prefix \+ '\/' \+ entry\.name : entry\.name\)/);
  assert.match(api, /files\.push\(\(prefix \? prefix \+ '\/' : ''\) \+ entry\.name\)/);
});

test('account deletion does not proceed when storage ownership cannot be enumerated', () => {
  const api = read('api/account.js');
  assert.match(api, /if \(!response\.ok\) throw new Error\('Could not safely list account storage objects/);
  assert.match(api, /if \(!conversations\.ok\) throw new Error\('Could not safely verify support attachment ownership/);
  assert.ok(api.indexOf('await listStorageFiles') < api.indexOf('/rpc/delete_shopmore_customer_account'));
});

test('account deletion reports incomplete storage cleanup instead of false full success', () => {
  const api = read('api/account.js');
  assert.match(api, /storage_cleanup_pending: true/);
  const storefront = read('index.html');
  assert.match(storefront, /deletionResult&&deletionResult\.storage_cleanup_pending/);
  assert.match(storefront, /some uploaded files still need cleanup/);
  assert.match(api, /return json\(res, 207,/);
});

test('account deletion paginates support conversations and batches storage removals', () => {
  const api = read('api/account.js');
  assert.match(api, /support_conversations\?user_id=eq\.[\s\S]*order=id\.asc&limit=1000&offset=/);
  assert.match(api, /offset \+= 1000/);
  assert.match(api, /cleanup\.prefixes\.slice\(offset, offset \+ 100\)/);
  assert.match(api, /offset \+= 100\)/);
});

test('supplier publishing migration stays isolated from the checkout order RPC', () => {
  const supplierSql = read('supabase/migrations/20261208120000_supplier_retail_storefront_publishing.sql');
  const checkoutSql = read('supabase/migrations/20261202210000_atomic_order_creation.sql');
  assert.doesNotMatch(supplierSql, /create or replace function public\.create_shopmore_order/i);
  assert.match(checkoutSql, /create or replace function public\.create_shopmore_order/i);
  assert.match(checkoutSql, /revoke all on function public\.create_shopmore_order\(uuid, jsonb, jsonb, text\) from public, anon, authenticated/i);
});

test('supplier storefront upsert refreshes all listing-owned product fields', () => {
  const sql = read('supabase/migrations/20261208120000_supplier_retail_storefront_publishing.sql');
  const upsertStart = sql.indexOf('on conflict (id) do update set');
  const upsertEnd = sql.indexOf('\n  else\n    update public.products set active=false', upsertStart);
  assert.notEqual(upsertStart, -1);
  assert.notEqual(upsertEnd, -1);
  const upsert = sql.slice(upsertStart, upsertEnd);
  for (const field of ['title','category','brand','price','description','image_url','images','stock','active','seller_id','updated_at']) {
    assert.match(upsert, new RegExp('\\b' + field + '\\s*=', 'i'), field + ' should refresh from the supplier listing');
  }
});

test('referral review audit events survive customer and administrator account deletion', () => {
  const sql = read('supabase/migrations/20261208180000_preserve_referral_review_audit_on_account_deletion.sql');
  for (const column of ['referral_id','referrer_id','referred_user_id','actor_admin_id']) {
    assert.match(sql, new RegExp('alter column ' + column + ' drop not null', 'i'));
    assert.match(sql, new RegExp('foreign key \\(' + column + '\\)[\\s\\S]*?on delete set null', 'i'));
  }
  assert.match(sql, /comment on table public\.customer_referral_review_events is[\s\S]*?retains decision, reason, and timestamp/i);
});

test('database account deletion blocks every allowlisted or admin-role account', () => {
  const sql = read('supabase/migrations/20261208180000_preserve_referral_review_audit_on_account_deletion.sql');
  assert.match(sql, /from public\.admin_allowlist where user_id = p_user_id/i);
  assert.match(sql, /from public\.profiles where id = p_user_id and role = 'admin'/i);
  assert.match(sql, /raise exception 'ADMIN_ACCOUNT_REQUIRES_SUPPORT'/i);
  const api = read('api/account.js');
  assert.match(api, /ADMIN_ACCOUNT_REQUIRES_SUPPORT/);
  assert.match(api, /Administrator accounts cannot be deleted from the customer dashboard/);
});


test('promotion redemption audit survives customer account deletion', () => {
  const sql = read('supabase/migrations/20261208180000_preserve_referral_review_audit_on_account_deletion.sql');
  assert.match(sql, /alter table public\.promotion_redemptions alter column user_id drop not null/i);
  assert.match(sql, /promotion_redemptions_user_id_fkey[\s\S]*references auth\.users\(id\) on delete set null/i);
  assert.match(sql, /update public\.promotion_redemptions set user_id = null/i);
});

test('B2B customer orders block self-service account deletion with a support message', () => {
  const sql = read('supabase/migrations/20261208180000_preserve_referral_review_audit_on_account_deletion.sql');
  assert.match(sql, /from public\.supplier_b2b_orders where buyer_user_id = p_user_id/i);
  assert.match(sql, /raise exception 'B2B_ORDERS_REQUIRE_SUPPORT'/i);
  const api = read('api/account.js');
  assert.match(api, /supplier_b2b_orders\\?buyer_user_id=eq\\./);
  assert.match(api, /B2B_ORDERS_REQUIRE_SUPPORT/);
  assert.match(api, /B2B supplier order records/);
});
