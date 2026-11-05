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
test('checkout uses trusted catalog category and never accepts a browser-calculated promotion amount',()=>{
 const orders=read('api/orders.js');
 assert.match(orders,/select=id,title,category,price,stock/);
 assert.match(orders,/rpc\/apply_automatic_promotion/);
 assert.match(orders,/p_cart_items/);
 assert.match(orders,/line_total: line\.price \* line\.quantity/);
 assert.match(orders,/else\s*\{\s*\/\/ Automatic promotions are optional\.[\s\S]*const promotionResponse/);
 assert.match(orders,/Automatic promotions are optional/);
 assert.match(orders,/continuing checkout/);
 assert.match(orders,/catch \(promotionError\)/);
 assert.doesNotMatch(orders,/body\.promotionDiscountAmount/);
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
