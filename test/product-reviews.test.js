const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');

test('reviews API only publishes approved reviews and allows any signed-in customer to submit', () => {
  const api = read('api/reviews.js');
  assert.ok(api.includes('status=eq.approved'));
  assert.ok(api.includes('requireUser(req, res)'));
  assert.ok(api.includes('&orders.or=(delivery_status.eq.delivered,status.eq.delivered)'));
  assert.ok(api.includes('verified_purchase: review.verified_purchase === true ? true : false'));
  assert.ok(api.includes("status: 'pending'"));
  assert.ok(api.includes('rating'));
  assert.ok(api.includes('already reviewed'));
});

test('review moderation is restricted to admins and only changes review moderation status', () => {
  const api = read('api/admin/reviews.js');
  assert.ok(api.includes('requireAdmin(req, res)'));
  assert.ok(api.includes('approved'));
  assert.ok(api.includes('rejected'));
  assert.ok(api.includes('pending'));
  assert.ok(api.includes("req.method === 'PATCH'"));
});

test('review database migration enforces one review per buyer and product and maintains approved aggregate ratings', () => {
  const sql = read('supabase/migrations/20261103230000_product_reviews.sql');
  assert.ok(sql.includes('create table if not exists public.product_reviews'));
  assert.ok(sql.includes('unique (product_id, user_id)'));
  assert.ok(sql.includes('verified_purchase'));
  assert.ok(sql.includes("default 'pending'"));
  assert.ok(sql.includes('security invoker'));
  assert.ok(sql.includes('avg(rating)'));
  assert.ok(sql.includes('count(*)'));
  assert.ok(sql.includes('enable row level security'));
  const invitations = read('supabase/migrations/20261224223134_product_review_invitations.sql');
  assert.ok(invitations.includes('product_review_requests'));
  assert.ok(invitations.includes('unique (order_id, product_id, user_id)'));
  assert.ok(invitations.includes('grant all on public.product_review_requests to service_role'));
});

test('storefront shows star summaries and a verified-purchase review form on product pages', () => {
  const html = read('index.html');
  assert.ok(html.includes('data-review-form'));
  assert.ok(html.includes('data-review-rating'));
  assert.ok(html.includes('Any signed-in customer can review this product.'));
  assert.ok(html.includes('loadProductReviews'));
  assert.ok(html.includes('fetch("/api/reviews"'));
  assert.ok(html.includes('★'));
});

test('server and Cloudflare route product review endpoints', () => {
  const server = read('server.js');
  const worker = read('cloudflare/worker.mjs');
  assert.ok(server.includes("'/api/reviews': './api/reviews.js'"));
  assert.ok(server.includes("'/api/admin/reviews': './api/admin/reviews.js'"));
  assert.ok(server.includes("'/api/admin/review-invitations': './api/admin/review-invitations.js'"));
  assert.ok(worker.includes("url.pathname.startsWith('/api/')"));
});

test('admin dashboard exposes a review moderation queue', () => {
  const admin = read('admin.html');
  assert.ok(admin.includes('data-tab="reviews"'));
  assert.ok(admin.includes('loadReviews'));
  assert.ok(admin.includes('data-review-approve'));
  assert.ok(admin.includes('data-review-reject'));
  assert.ok(admin.includes('send-historical-review-invitations'));
  assert.ok(admin.includes('runHistoricalReviewInvitations'));
  const invitationApi = read('api/admin/review-invitations.js');
  assert.ok(invitationApi.includes('requireAdmin'));
  assert.ok(invitationApi.includes('status.eq.delivered'));
  const sender = read('api/_review-invitations.js');
  assert.ok(sender.includes("order.delivery_status !== 'delivered'"));
  assert.ok(sender.includes("order.payment_status !== 'paid'"));
  assert.ok(sender.includes('sendShopMoreEmail'));
  assert.ok(sender.includes('customer_opted_out'));
  assert.ok(sender.includes('status=eq.failed'));
});


test('product review customer avatars stay circular and cannot stretch into the rating row', () => {
  const html = read('index.html');
  const style = html.split('<style id="shopmore-review-avatar-crop-v1">')[1]?.split('</style>')[0] || '';
  assert.ok(style, 'review avatar override must be present');
  assert.match(style, /width:44px!important[\s\S]*height:44px!important[\s\S]*border-radius:50%!important[\s\S]*overflow:hidden!important/);
  assert.match(style, /\.product-review-avatar-image\{[\s\S]*position:absolute!important[\s\S]*inset:0!important[\s\S]*width:100%!important[\s\S]*height:100%!important[\s\S]*object-fit:cover!important/);
});


test('cart recommendations show six products with a visible add-to-cart action wired to the cart', () => {
  const html = read('index.html');
  assert.match(html, /var recs=products\.filter[\s\S]*?\.slice\(0,6\)/);
  assert.ok(html.includes('data-cart-recommend='));
  assert.ok(html.includes('🛒 Add to cart'));
  assert.match(html, /cartRecommend=e\.target[\s\S]*?add\(cartRecommend\.dataset\.cartRecommend,1,cartRecommend\)/);
  assert.match(html, /#app \.cart-recommendation button\{display:flex[\s\S]*?width:100%[\s\S]*?visibility:visible/);
});

test('homepage product card Add to Cart opens the option sheet only for products with options', () => {
  const html = read('index.html');
  assert.match(html, /document\.querySelectorAll\("\[data-add\]"\)\.forEach\(function\(b\)\{b\.onclick=function\(event\)\{event\.preventDefault\(\);event\.stopPropagation\(\);handleHomepageQuickAdd\(b\.dataset\.add,b\)\}\}\);/);
  assert.match(html, /function productHasSelectableOptions\(product\)/);
  assert.match(html, /function handleHomepageQuickAdd\(id,source\)[\s\S]*?if\(productHasSelectableOptions\(product\)\)\{\s*openHomepageCartSheet\(id,source\)/);
  assert.match(html, /function openHomepageCartSheet\(id,source\)/);
  assert.match(html, /if\(addButton\)addButton\.onclick=function\(\)\{var c=picked\[id\]\|\|\{qty:1\},selectionError=validateProductSelection\(p,c\);if\(selectionError\)\{toast\(selectionError\)/);\n  assert.doesNotMatch(html, /if\(addButton\)addButton\.onclick=function\(\)\{if\(productHasSelectableOptions\(p\)\)\{closeHomepageCartSheet\(\);window\.location\.href/);
  assert.match(html, /data-sheet-add/);
  assert.match(html, /data-sheet-qty/);
  assert.match(html, /shopmore-bend-to-cart/);
});
