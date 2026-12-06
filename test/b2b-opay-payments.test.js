const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');

const migration = read('supabase/migrations/20261206150000_supplier_b2b_opay_subscription_billing.sql');
const helper = read('api/_b2b-opay.js');
const createApi = read('api/b2b/opay/create.js');
const statusApi = read('api/b2b/opay/status.js');
const callbackApi = read('api/b2b/opay/callback.js');
const billingApi = read('api/supplier/billing.js');
const supplierPlanApi = read('api/supplier/plan.js');
const cleanupApi = read('api/_cleanup.js');
const server = read('server.js');
const buyerPage = read('wholesale.html');
const supplierPage = read('supplier-orders.html');
const docs = read('docs/b2b-opay-payments.md');

test('B2B subscription invoices and payments are private, separate and idempotent', () => {
  for (const table of ['supplier_subscription_invoices','supplier_subscription_payments']) {
    assert.match(migration, new RegExp('create table if not exists public\\.' + table));
    assert.match(migration, new RegExp('alter table public\\.' + table + ' enable row level security'));
  }
  assert.match(migration, /revoke all on public\.supplier_subscription_invoices,public\.supplier_subscription_payments[\s\S]*from public,anon,authenticated/);
  assert.match(migration, /provider_reference text not null unique/);
  assert.match(migration, /opay_qr_code text/);
  assert.match(migration, /opay_expires_at timestamptz/);
  assert.match(migration, /supplier_b2b_orders_opay_expiry_idx/);
  assert.match(migration, /supplier_subscription_invoices_one_pending_per_plan_uidx/);
  assert.match(migration, /where status='pending'/);
  assert.match(migration, /invoice_id uuid not null unique/);
  assert.match(helper, /async function closePayment\(/);
  assert.match(helper, /async function closeUnpaidPayment\(/);
  assert.match(helper, /function b2bPaymentsConfigured\(\)/);
  assert.match(helper, /return String\(process\.env\.B2B_OPAY_ENABLED/);
  assert.match(createApi, /closeUnpaidPayment\(pendingInvoice\.provider_reference/);
  assert.match(createApi, /opay_expires_at: expiresAt/);
  assert.match(createApi, /closeUnpaidPayment\(reference, order\.opay_order_no \|\| null\)/);
  assert.match(createApi, /const sameAmount = Number\(pendingInvoice\.amount\) === Number\(plan\.monthly_fee\)/);
  assert.match(createApi, /!samePlan \|\| !sameAmount/);
  assert.match(createApi, /OPay has not confirmed that the earlier payment is closed/);
  assert.match(supplierPlanApi, /closeUnpaidPayment\(invoice\.provider_reference/);
  assert.match(supplierPlanApi, /OPay has not confirmed that the existing payment session is closed/);
  assert.match(statusApi, /closeUnpaidPayment\(reference, orderNo \|\| null\)/);
  assert.match(statusApi, /row\.opay_expires_at/);
  assert.match(statusApi, /row\.payment_status === 'not_started'/);
  assert.match(statusApi, /status: 'EXPIRED', retry: true/);
  assert.match(statusApi, /payment_status: 'not_started'/);
  assert.match(statusApi, /OPay closed the payment but ShopMore could not update the invoice/);
});

test('supplier plan changes cannot replace an OPay QR until OPay confirms a terminal state', () => {
  assert.match(supplierPlanApi, /if \(pendingInvoices\.length && !b2bPaymentsConfigured\(\)\)/);
  assert.match(supplierPlanApi, /closeUnpaidPayment\(invoice\.provider_reference, invoice\.opay_order_no \|\| null\)/);
  assert.match(supplierPlanApi, /if \(!invoice\.provider_reference\)/);
  assert.match(supplierPlanApi, /\['CLOSE','FAIL','NOT_FOUND'\]/);
  assert.ok(supplierPlanApi.indexOf('closeUnpaidPayment(invoice.provider_reference') < supplierPlanApi.indexOf('select_supplier_subscription_plan'));
  assert.match(createApi, /closeUnpaidPayment\(pendingInvoice\.provider_reference/);
  assert.match(statusApi, /expires_at/);
  assert.match(statusApi, /closeUnpaidPayment\(reference, orderNo \|\| null\)/);
});

test('expired subscription and wholesale QR sessions are reconciled by the backend cleanup loop', () => {
  assert.match(cleanupApi, /cleanupExpiredSupplierSubscriptionInvoices/);
  assert.match(cleanupApi, /cleanupExpiredSupplierB2BOrderPayments/);
  assert.match(cleanupApi, /payment_status: 'not_started'/);
  assert.match(cleanupApi, /closeUnpaidPayment\(order\.payment_reference/);
  assert.match(cleanupApi, /opay_expires_at=lte\./);
  assert.match(cleanupApi, /b2bPaymentsConfigured\(\)/);
  assert.match(cleanupApi, /closeUnpaidPayment\(invoice\.provider_reference/);
  assert.match(cleanupApi, /applyVerifiedPayment\(invoice\.provider_reference, result\.data\)/);
  assert.match(cleanupApi, /expires_at=lte\./);
  assert.match(server, /cleanupExpiredSupplierSubscriptionInvoices\(\)/);
  assert.match(server, /cleanupExpiredSupplierB2BOrderPayments\(\)/);
  assert.match(buyerPage, /status\.retry\|\|status\.status==='EXPIRED'/);
  assert.match(supplierPage, /status\.status==='EXPIRED'/);
  assert.match(cleanupApi, /Do not mark the invoice expired when the provider result is uncertain/);
});

test('subscription payment requires exact NGN amount and never bypasses supplier verification', () => {
  assert.match(migration, /round\(p_paid_amount,2\)<>v_invoice\.amount/);
  assert.match(migration, /upper\(p_currency\)<>v_invoice\.currency/);
  assert.match(migration, /p_paid_at>v_invoice\.expires_at/);
  assert.match(callbackApi, /applyVerifiedPayment\(reference, verified, transactionTime\)/);
  assert.match(helper, /applyVerifiedPayment\(reference, data, trustedTransactionTime\)/);
  assert.match(migration, /subscription_status='active'/);
  assert.match(migration, /v_seller\.selected_plan_id is distinct from v_invoice\.plan_id/);
  assert.match(migration, /supplier_status_unchanged/);
  assert.doesNotMatch(migration, /set seller_status='active'|verification_status='verified'/);
  assert.match(migration, /revoke all on function public\.apply_supplier_subscription_opay_payment[\s\S]*from public,anon,authenticated/);
  assert.match(migration, /grant execute on function public\.apply_supplier_subscription_opay_payment[\s\S]*to service_role/);
});

test('B2B OPay payment creation uses server totals, requires accepted orders and separate sandbox secrets', () => {
  assert.match(createApi, /requireUser\(req, res\)/);
  assert.match(createApi, /b2bPaymentsEnabled\(\)/);
  assert.match(createApi, /B2B_OPAY_PRIVATE_KEY/);
  assert.match(createApi, /B2B_OPAY_MERCHANT_ID/);
  assert.match(createApi, /opayEndpoint\(process\.env\.B2B_OPAY_CREATE_URL\)/);
  assert.match(helper, /testapi\.opaycheckout\.com.*liveapi\.opaycheckout\.com/);
  assert.match(helper, /data\.reference.*reference/);
  assert.match(helper, /\['02006', '00012', '02812'\]/);
  assert.match(helper, /data\.orderNo.*orderNo/);
  assert.match(helper, /OPay accepts exactly one lookup key/);
  assert.doesNotMatch(helper.slice(helper.indexOf('async function queryPaymentStatus'), helper.indexOf('async function closePayment')), /payload\.orderNo/);
  assert.match(helper, /hostname !== 'qrm\.operapay\.com'/);
  assert.match(helper, /createHost === statusHost/);
  assert.match(createApi, /create and status URLs must use the same environment/);
  assert.doesNotMatch(helper, /data\.(createTime|timestamp)/);
  assert.match(helper, /trustedTransactionTime/);
  assert.doesNotMatch(callbackApi, /verified\.timestamp = payload\.timestamp/);
  assert.match(createApi, /B2B_OPAY_EXPIRE_MINUTES/);
  assert.match(createApi, /unit !== 100/);
  assert.doesNotMatch(createApi, /process\.env\.OPAY_EXPIRE_MINUTES/);
  assert.match(createApi, /return 'https:\/\/shopmore\.best'/);
  assert.doesNotMatch(createApi, /req\.headers\.host/);
  assert.match(createApi, /product: \{ name: details\.productName \}/);
  assert.doesNotMatch(createApi, /returnUrl:|userInfo:|expireAt:/);
  assert.match(createApi, /Resuming the existing OPay QR session/);
  assert.match(createApi, /The supplier must accept the order before payment can start/);
  assert.match(createApi, /Number\(order\.subtotal\)/);
  assert.match(createApi, /Number\(plan\.monthly_fee\)/);
  assert.match(createApi, /opay_qr_code: qrCode/);
  assert.doesNotMatch(createApi, /body\.(amount|total|price|currency)/);
  assert.doesNotMatch(createApi, /process\.env\.OPAY_PRIVATE_KEY|process\.env\.OPAY_MERCHANT_ID|process\.env\.OPAY_CREATE_URL/);
});

test('OPay callbacks require the documented signature and independent status verification', () => {
  assert.match(helper, /createHmac\('sha3-512'/);
  assert.match(helper, /truthyProviderFlag\(data\.refunded\)/);
  assert.match(helper, /truthyProviderFlag\(data\.isVoided\)/);
  assert.match(callbackApi, /payload\.refunded/);
  assert.match(helper, /createHmac\('sha512'/);
  assert.match(helper, /api\/v1\/international\/payment\/close/);
  assert.match(helper, /orderStatus/);
  assert.match(callbackApi, /timingSafeHexEqual/);
  assert.match(callbackApi, /queryPaymentStatus\(reference, orderNo\)/);
  assert.match(helper, /confirm_supplier_b2b_order_payment/);
  assert.match(helper, /apply_supplier_subscription_opay_payment/);
  assert.match(statusApi, /requireUser\(req, res\)/);
  assert.match(statusApi, /b2bPaymentsConfigured\(\)/);
  assert.match(supplierPlanApi, /b2bPaymentsConfigured\(\)/);
  assert.match(callbackApi, /b2bPaymentsConfigured\(\)/);
});

test('B2B OPay application never uses retail orders or retail payment endpoints', () => {
  assert.doesNotMatch(createApi + helper + callbackApi + statusApi, /\/rest\/v1\/(orders|order_items)(\?|\/)/);
  assert.doesNotMatch(createApi + helper + callbackApi + statusApi, /api\.flutterwave\.com|api\.paystack\.co/);
  assert.match(server, /'\/api\/b2b\/opay\/create'/);
  assert.match(server, /'\/api\/b2b\/opay\/status'/);
  assert.match(server, /'\/api\/b2b\/opay\/callback'/);
  assert.match(server, /'\/api\/supplier\/billing'/);
});

test('buyer wholesale workspace exposes OPay only after supplier acceptance', () => {
  assert.match(buyerPage, /o\.status==='accepted'&&o\.payment_status!=='paid'/);
  assert.match(buyerPage, /Pay with OPay/);
  assert.match(buyerPage, /ordersPaymentEnabled&&o\.status==='accepted'/);
  assert.match(buyerPage, /\/api\/b2b\/opay\/create/);
  assert.match(buyerPage, /\/api\/b2b\/opay\/status/);
});

test('supplier workspace can pay selected subscription and verify return status', () => {
  assert.match(supplierPage, /Supplier subscription/);
  assert.match(supplierPage, /\/api\/supplier\/billing/);
  assert.match(supplierPage, /\/api\/b2b\/opay\/create/);
  assert.match(supplierPage, /\/api\/b2b\/opay\/status/);
  assert.match(supplierPage, /OPay subscription payments are not enabled yet/);
  assert.match(billingApi, /b2bPaymentsEnabled\(\)/);
  assert.match(billingApi, /requireUser\(req, res\)/);
});

test('all new JavaScript and page scripts parse without executing payments', () => {
  for (const file of ['api/_b2b-opay.js','api/b2b/opay/create.js','api/b2b/opay/status.js','api/b2b/opay/callback.js','api/supplier/billing.js','api/supplier/plan.js','api/_cleanup.js']) {
    assert.doesNotThrow(() => new vm.Script(read(file)), file);
  }
  for (const file of ['wholesale.html','supplier-orders.html']) {
    const html = read(file);
    const scripts = [...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)].map(match => match[1]).filter(source => source.trim());
    assert.equal(scripts.length, 1, file);
    assert.doesNotThrow(() => new vm.Script(scripts[0]), file + ' inline script');
  }
  assert.match(docs, /B2B_OPAY_ENABLED/);
  assert.match(docs, /Keep it `false` by default/);
  assert.match(docs, /Turn it back to `false` when the rehearsal is complete/);
});
