const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');

const api = read('api/b2b/catalogue.js');
const ordersApi = read('api/b2b/orders.js');
const page = read('wholesale.html');
const server = read('server.js');
const build = read('scripts/build-cloudflare.js');
const productsApi = read('api/products.js');
const retailOrdersApi = read('api/orders.js');

test('buyer wholesale catalogue requires an authenticated ShopMore buyer session', () => {
  assert.match(api, /requireUser\(req, res\)/);
  assert.ok(api.indexOf('requireUser(req, res)') < api.indexOf("if (req.method !== 'GET')"));
  assert.match(api, /if \(!session\) return;/);
});

test('only currently verified, active, subscribed suppliers on active plans are eligible', () => {
  assert.match(api, /verification_status=eq\.verified/);
  assert.match(api, /seller_status=eq\.active/);
  assert.match(api, /subscription_status=eq\.active/);
  assert.match(api, /current_period_end=gt\./);
  assert.match(api, /selected_plan_id=not\.is\.null/);
  assert.match(api, /supplier_subscription_plans\?select=id&active=eq\.true/);
  assert.match(api, /activePlanIds\.has\(String\(account\.selected_plan_id\)\)/);
});

test('catalogue exposes only approved, in-stock supplier listings and wholesale tiers', () => {
  assert.match(api, /status=eq\.approved&available_quantity=gt\.0/);
  assert.match(api, /supplier_wholesale_price_tiers\?select=listing_id,minimum_quantity,unit_price,sort_order/);
  assert.match(api, /minimum_order_quantity/);
  assert.match(api, /available_quantity/);
  assert.match(api, /price_tiers/);
  assert.doesNotMatch(api, /status=eq\.(draft|pending|under_review|rejected)/);
});

test('buyer API never selects private supplier contact, identity or banking fields', () => {
  assert.match(api, /select=user_id,business_name,business_category,selected_plan_id/);
  assert.doesNotMatch(api, /contact_phone|business_address|bank_account|identity_verification_ref|bank_verification_ref|verification_rejection_reason/);
  assert.doesNotMatch(api, /commission_rate|commission_amount|supplier_net/);
});

test('buyer catalogue validates image links as HTTPS and returns payment/stock-reservation flags as false', () => {
  assert.match(api, /https:/);
  assert.match(api, /payment_enabled: false/);
  assert.match(api, /stock_reservation_enabled: false/);
  assert.match(page, /Sending a request does not take payment or reserve stock/);
});

test('buyer order request payload sends listing references and quantities, never client prices or totals', () => {
  assert.match(page, /items\.push\(\{listingId:p\.id,quantity:quantity\}\)/);
  assert.match(page, /api\('\/api\/b2b\/orders',\{supplierId:supplierId,items:items,buyerNote:/);
  assert.match(ordersApi, /p_items: items/);
  assert.match(ordersApi, /create_supplier_b2b_order_request/);
  assert.doesNotMatch(page, /unitPrice:|unit_price:|totalPrice:|subtotal:/);
});

test('buyer page has login gating, supplier search, category filter, quantity entry and request history', () => {
  for (const token of ['auth-panel','workspace','id="search"','id="category"','data-qty','Send order request','My wholesale requests','refresh-orders']) {
    assert.ok(page.includes(token), 'missing buyer page feature: ' + token);
  }
  assert.match(page, /data-cancel/);
  assert.match(page, /action:'cancel'/);
  assert.match(page, /noindex,nofollow/);
});

test('buyer page includes responsive layouts and prevents horizontal overflow', () => {
  assert.match(page, /overflow-x:hidden/);
  assert.match(page, /min-width:0/);
  assert.match(page, /@media\(max-width:700px\)/);
  assert.match(page, /@media\(max-width:390px\)/);
  assert.match(page, /grid-template-columns:1fr/);
});

test('buyer page inline JavaScript parses and no payment gateway integration is called', () => {
  const scripts=[...page.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)]
    .filter(match=>!/\bsrc\s*=/.test(match[1])).map(match=>match[2]).filter(source=>source.trim());
  assert.equal(scripts.length,1);
  assert.doesNotThrow(()=>new vm.Script(scripts[0]));
  assert.doesNotMatch(api+page,/api\.flutterwave\.com|api\.paystack\.co|FLW_SECRET_KEY|PAYSTACK_SECRET_KEY|checkout_url|payment_link/i);
});

test('Node and Cloudflare explicitly allow the isolated buyer page and catalogue API', () => {
  assert.match(server, /'\/api\/b2b\/catalogue': '\.\/api\/b2b\/catalogue\.js'/);
  assert.match(server, /'wholesale\.html'/);
  assert.match(build, /'wholesale\.html'/);
  assert.match(build, /Required public storefront asset missing/);
});

test('approved retail supplier products share the B2C catalogue while wholesale requests remain separate', () => {
  assert.doesNotMatch(productsApi, /seller_id=is\.null/);
  assert.doesNotMatch(retailOrdersApi, /seller_id=is\.null/);
  assert.doesNotMatch(api, /public\.products/);
  assert.match(read('supabase/migrations/20261208120000_supplier_retail_storefront_publishing.sql'), /sync_supplier_listing_to_storefront/);
});

test('existing buyer orders endpoint does not reveal supplier commission ledger data', () => {
  assert.doesNotMatch(ordersApi, /supplier_b2b_commission_ledger|commission_rate|commission_amount|supplier_net/);
});
