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
