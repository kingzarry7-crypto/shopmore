const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');

const migration = read('supabase/migrations/20261206141320_supplier_onboarding_and_plans.sql');
const applicationApi = read('api/supplier/application.js');
const plansApi = read('api/supplier/plans.js');
const planApi = read('api/supplier/plan.js');
const page = read('supplier-application.html');
const server = read('server.js');
const cloudflareBuild = read('scripts/build-cloudflare.js');

test('supplier plan catalogue contains the published tiers and pricing, without enabling checkout', () => {
  assert.match(migration, /'starter','Starter'.*10000,0\.05/s);
  assert.match(migration, /'professional','Professional'.*25000,0\.035/s);
  assert.match(migration, /'enterprise','Enterprise'.*null,null/s);
  assert.match(plansApi, /payment_enabled: false/);
  assert.match(page, /No payment is collected at this stage/);
});

test('supplier application requires a ShopMore user session and validates its business details', () => {
  assert.match(applicationApi, /requireUser\(req, res\)/);
  assert.match(applicationApi, /businessName\.length < 2/);
  assert.match(applicationApi, /contactPhone\.length < 7/);
  assert.match(applicationApi, /registrationType === 'registered'/);
  assert.match(applicationApi, /termsAccepted/);
  assert.match(migration, /p_terms_accepted/);
  assert.match(migration, /CAC registration number/);
});

test('supplier application submission is idempotent while an application is already under review', () => {
  assert.match(migration, /verification_status not in \('not_submitted','rejected','needs_information'\)/);
  assert.match(migration, /already_submitted/);
  assert.match(applicationApi, /already_submitted/);
});

test('existing supplier account with not_submitted status still receives the application form', () => {
  assert.match(page, /var state=application&&String\(application\.verification_status\|\|'not_submitted'\)/);
  assert.match(page, /if\(application&&state!=='not_submitted'\)\s*\{\s*renderStatus\(\);\s*return;/);
  assert.match(page, /formMode='application';\s*hide\('application-status'\);\s*populateApplicationForm\(\);\s*show\('application-form'\)/);
  assert.match(page, /function populateApplicationForm\(\)[\s\S]*?selectedPlanId=application\.selected_plan_id\|\|selectedPlanId/);
  assert.match(page, /await api\('\/api\/supplier\/application',body,'POST'\)/);
});

test('plan changes are authenticated and blocked for a currently active paid subscription', () => {
  assert.match(planApi, /requireUser\(req, res\)/);
  assert.match(planApi, /select_supplier_subscription_plan/);
  assert.match(migration, /subscription_status='active'/);
  assert.match(migration, /Contact ShopMore support to change an active supplier subscription/);
});

test('supplier subscription checkout is restricted to approved suppliers and uses verified Flutterwave billing', () => {
  const subscriptionApi = read('api/supplier/subscription.js');
  const paymentHelper = read('api/_supplier-subscription-payments.js');
  const webhook = read('api/flutterwave/webhook.js');
  const billingMigration = read('supabase/migrations/20261206182454_supplier_subscription_billing.sql');
  assert.match(subscriptionApi, /requireUser\(req, res\)/);
  assert.match(subscriptionApi, /verification_status !== 'verified'/);
  assert.match(subscriptionApi, /payment_options: 'card, banktransfer'/);
  assert.match(subscriptionApi, /api\.flutterwave\.com\/v3\/payments/);
  assert.match(paymentHelper, /apply_supplier_plan_invoice_payment/);
  assert.match(paymentHelper, /transaction\.status[\s\S]*?successful/);
  assert.match(paymentHelper, /transaction\.currency[\s\S]*?NGN/);
  assert.match(paymentHelper, /transaction\.tx_ref[\s\S]*?ref/);
  assert.match(billingMigration, /create_supplier_plan_invoice/);
  assert.match(billingMigration, /apply_supplier_plan_invoice_payment/);
  assert.match(billingMigration, /verification_status <> 'verified'/);
  assert.match(webhook, /ref\.startsWith\('SMSUB_'\)/);
  assert.match(page, /start-subscription-payment/);
  assert.match(page, /Payment confirmed/);
  assert.match(page, /Do not pay again/);
  assert.match(planApi, /payment_enabled: false/);
  assert.match(planApi, /No payment has been taken/);
});

test('supplier application API routes and standalone page are registered for Node and Cloudflare', () => {
  assert.match(server, /'\/api\/supplier\/plans': '\.\/api\/supplier\/plans\.js'/);
  assert.match(server, /'\/api\/supplier\/application': '\.\/api\/supplier\/application\.js'/);
  assert.match(server, /'\/api\/supplier\/plan': '\.\/api\/supplier\/plan\.js'/);
  assert.match(server, /'\/api\/supplier\/subscription': '\.\/api\/supplier\/subscription\.js'/);
  assert.match(server, /'supplier-application\.html'/);
  assert.match(server, /'seller-dashboard\.html'/);
  assert.match(cloudflareBuild, /seller-dashboard\.html/);
  assert.match(cloudflareBuild, /supplier-application\.html/);
});

test('supplier sign-in returns to the application and the account callout has readable contrast', () => {
  const index = read('index.html');
  assert.match(page, /id="supplier-email-login"/);
  assert.match(page, /client\.auth\.signInWithPassword/);
  assert.match(page, /client\.auth\.signInWithOtp/);
  assert.match(page, /client\.auth\.verifyOtp/);
  assert.match(page, /shouldCreateUser:false/);
  assert.match(page, /async function configAndAuth\(\)[\s\S]*?var fallback=\{supabaseUrl:/);
  assert.match(page, /await configAndAuth\(\);\s*hide\('loading'\);\s*if\(!session\)/);
  assert.ok(page.indexOf('await configAndAuth();') < page.indexOf('await loadAccount();', page.indexOf('(async function init')));
  assert.match(page, /if\(!client\|\|!client\.auth\)/);
  assert.match(index, /background:linear-gradient\(135deg,#fbf7ed,#fffdf7\)/);
  assert.match(index, /color:#182522/);
  assert.match(index, /supplierProfileCard/);
  assert.match(index, /ShopMore supplier profile/);
  assert.match(index, /href=\"\/seller-dashboard\.html\"/);
});

test('supplier application page inline JavaScript parses successfully', () => {
  const scripts = [...page.matchAll(/<script>([\s\S]*?)<\/script>/g)];
  assert.equal(scripts.length, 1);
  assert.doesNotThrow(() => new vm.Script(scripts[0][1]));
});

test('existing customer catalogue and checkout still exclude seller products', () => {
  const protections = read('test/seller-marketplace.test.js');
  assert.match(protections, /approved supplier products are exposed to retail catalogue and protected by seller-aware checkout/);
  assert.match(read('api/products.js'), /supplier.verification_status==='verified'/);
  assert.match(read('api/orders.js'), /active=eq\.true&select=id,title,category,price,stock,seller_id/);
});

test('seller dashboard inline JavaScript parses and only unlocks seller tools for verified active subscriptions', () => {
  const dashboard = read('seller-dashboard.html');
  assert.match(dashboard, /\/api\/supplier\/subscription/);
  assert.match(dashboard, /verification_status/);
  assert.match(dashboard, /subscription_status/);
  assert.match(dashboard, /verified&&subActive&&a\.seller_status==='active'/);
  assert.match(dashboard, /href=\"\/supplier-listings\.html\"/);
  assert.match(dashboard, /href=\"\/supplier-orders\.html\"/);
  const scripts = [...dashboard.matchAll(/<script>([\s\S]*?)<\/script>/g)];
  assert.equal(scripts.length, 1);
  assert.doesNotThrow(() => new vm.Script(scripts[0][1]));
});
