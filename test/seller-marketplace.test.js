const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');

test('seller APIs are mounted without replacing existing OPay routes', () => {
  const server = read('server.js');
  for (const route of ['/api/seller/apply','/api/seller/billing','/api/seller/dashboard','/api/seller/products','/api/flutterwave/webhook','/api/opay/create','/api/opay/callback']) {
    assert.match(server, new RegExp(route.replaceAll('/', '\\/')));
  }
  assert.match(server, /pathname === '\/seller'/);
});

test('seller subscription and commission migration enforces ownership and idempotency', () => {
  const sql = read('supabase/migrations/20261105014500_seller_marketplace_flutterwave.sql');
  assert.match(sql, /seller_accounts/);
  assert.match(sql, /seller_id uuid/);
  assert.match(sql, /enable row level security/i);
  assert.match(sql, /using \(seller_id = \(select auth\.uid\(\)\)\)/i);
  assert.match(sql, /unique references public\.order_items\(id\)/i);
  assert.match(sql, /on conflict \(order_item_id\) do nothing/i);
  assert.match(sql, /on conflict \(flutterwave_transaction_id\) do nothing/i);
  assert.match(sql, /commission_rate numeric\(5,4\) not null default 0\.05/);
});

test('seller checkout verifies Flutterwave webhook and transaction before extending access', () => {
  const billing = read('api/seller/billing.js');
  const webhook = read('api/flutterwave/webhook.js');
  assert.doesNotMatch(billing, /payment_plan:|FLW_SELLER_PLAN_ID/);
  assert.match(billing, /amount:5000,currency:'NGN'/);
  assert.match(webhook, /verif-hash/);
  assert.match(webhook, /transactions\/.*\/verify/);
  assert.match(webhook, /apply_seller_subscription_payment/);
  assert.match(webhook, /customer_order/);
  assert.match(webhook, /payment_status:'paid',status:'paid'/);
  assert.match(webhook, /NGN/);
});

test('seller order data is scoped to seller-owned items and expired sellers cannot sell', () => {
  const orders = read('api/orders.js');
  const dashboard = read('api/seller/dashboard.js');
  const products = read('api/products.js');
  assert.match(orders, /seller_id: p\.seller_id/);
  assert.match(orders, /subscription_status !== 'active'/);
  assert.match(dashboard, /order_items\?seller_id=eq\./);
  assert.match(products, /products\.filter\(function\(p\)\{return !p\.seller_id\|\|active\.has\(p\.seller_id\);\}\)/);
});

test('seller portal is included in Cloudflare static output and does not expose secret keys', () => {
  const build = read('scripts/build-cloudflare.js');
  const page = read('seller.html');
  assert.match(build, /'seller\.html'/);
  assert.match(page, /api\/seller\/billing/);
  assert.doesNotMatch(page, /FLW_SECRET_KEY|SUPABASE_SERVICE_ROLE_KEY|FLUTTERWAVE_SECRET_KEY/);
  const scriptStart = page.indexOf('<script>', page.indexOf('</head>'));
  const scriptEnd = page.indexOf('</script>', scriptStart);
  assert.ok(scriptStart >= 0 && scriptEnd > scriptStart, 'seller portal should contain its application script');
  new vm.Script(page.slice(scriptStart + 8, scriptEnd));
});


test('homepage newsletter is available on Contact Support, not the homepage', () => {
  const home = read('index.html');
  const homeSection = home.slice(home.indexOf('function home()'), home.indexOf('function shop()'));
  const contactSection = home.slice(home.indexOf('function contact()'), home.indexOf('function notFound()'));
  assert.doesNotMatch(homeSection, /Get deals before anyone else|id="newsletter-form"|Save more on everyday picks/);
  assert.match(contactSection, /Get deals before anyone else/);
  assert.match(contactSection, /id="newsletter-form"/);
});

test('seller sales dashboard remains visible for registered sellers without an active subscription', () => {
  const page = read('seller.html');
  assert.match(page, /<h2>Sales dashboard<\/h2>/);
  assert.match(page, /show\('dashboard',true\)/);
  assert.match(page, /show\('seller-readonly-notice',!billing\.active\)/);
  assert.match(page, /show\('product-panel',billing\.active\)/);
  assert.match(page, /await loadDashboard\(\)/);
});
