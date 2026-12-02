const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const read=file=>fs.readFileSync(path.join(__dirname,'..',file),'utf8');
test('automatic promotions use a private owner-managed campaign table and service-role RPC',()=>{
 const sql=read('supabase/migrations/20261103210000_automatic_promotions.sql');
 assert.match(sql,/create table if not exists public\.promotions/i);
 assert.match(sql,/enable row level security/i);
 assert.match(sql,/revoke all on table public\.promotions from public, anon, authenticated, service_role/i);
 assert.match(sql,/apply_automatic_promotion/i);
 assert.match(sql,/for update/i);
 assert.match(sql,/promotion_redemptions/i);
 assert.match(sql,/max_redemptions/i);
 assert.match(sql,/per_user_limit/i);
 assert.match(sql,/starts_at/i);assert.match(sql,/ends_at/i);
 assert.match(sql,/promotion_discount_amount = 0/i);
});
test('checkout sends no browser price or discount and promotion eligibility uses locked database catalog values',()=>{
 const orders=read('api/orders.js');
 const sql=read('supabase/migrations/20261202210000_atomic_order_creation.sql');
 assert.match(orders,/rpc\/create_shopmore_order/);
 assert.match(orders,/p_items: orderItems/);
 assert.match(orders,/p_coupon_code: couponCode \|\| null/);
 assert.doesNotMatch(orders,/body\.promotionDiscountAmount|body\.discountAmount|body\.total/);
 assert.match(sql,/v_cart_items := v_cart_items \|\| jsonb_build_array/);
 assert.match(sql,/v_product\.category/);
 assert.match(sql,/v_price \* v_quantity/);
 assert.match(sql,/public\.apply_automatic_promotion/);
 assert.match(sql,/for update/);
});
test('automatic promotion failure is surfaced without blocking a valid checkout order',()=>{
 const sql=read('supabase/migrations/20261202210000_atomic_order_creation.sql');
 const orders=read('api/orders.js');
 const html=read('index.html');
 assert.match(sql,/v_promotion_failed\s+boolean/i);
 assert.match(sql,/'promotion_failed',\s*v_promotion_failed/i);
 assert.match(orders,/promotion_warning:\s*created\.promotion_failed\s*===\s*true/);
 assert.match(html,/id="promotion-failure-block"/);
 assert.match(html,/Automatic promotions could not be applied, but your order was created successfully/);
 assert.match(html,/promotionFailureBlock\.hidden=false/);
});
test('owner promotion manager validates campaign scope and date windows',()=>{
 const api=read('api/admin/promotions.js');
 const admin=read('admin.html');
 assert.match(api,/requireAdmin/);assert.match(api,/percentage/);assert.match(api,/maximum_discount/);
 assert.match(api,/starts_at/);assert.match(api,/ends_at/);
 assert.match(admin,/data-tab="promotions"/);assert.match(admin,/function promotionsView\(/);
 assert.match(admin,/\/api\/admin\/promotions/);
});
test('storefront announces current active promotions without exposing campaign management',()=>{
 const api=read('api/promotions.js'),html=read('index.html'),ticker=read('assets/promotion-countdown.js');
 assert.match(api,/active=eq\.true/);assert.match(api,/starts_at/);assert.match(api,/ends_at/);
 assert.match(ticker,/fetch\('\/api\/promotions'/);
 assert.match(ticker,/DISCOUNT APPLIED AUTOMATICALLY AT CHECKOUT/);
});
