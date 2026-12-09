const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');

test('customer checkout and order history expose only Flutterwave hosted payment', () => {
  const html = read('index.html');
  assert.doesNotMatch(html, /showManualTransfer|startOpay|showOpay|data-manual-transfer|paymentReference|transfer-reference-form|OPay|PalmPay|sm-transfer-list|sm-wallet-mark/i);
  assert.ok(html.includes('ShopMore Secure Checkout'));
  assert.ok(html.includes('Secure payment with Flutterwave'));
  assert.ok(html.includes('Your payments are securely processed by Flutterwave'));
  assert.ok(html.includes('Flutterwave’s secure hosted page'));
});

test('legacy payment URLs are unmounted from the Railway server and their handlers are retired', () => {
  const server = read('server.js');
  for (const route of ['/api/opay/create', '/api/opay/status', '/api/opay/callback']) assert.equal(server.includes(route), false);
  for (const file of ['api/opay/create.js', 'api/opay/status.js', 'api/opay/callback.js']) {
    const source = read(file);
    assert.ok(source.includes('json(res, 410'));
    assert.ok(source.includes('Complete customer checkout through Flutterwave only'));
    assert.doesNotMatch(source, /OPay manual checkout|PalmPay manual checkout/i);
  }
});

test('database migration rejects non-Flutterwave new orders and disables legacy manual approval RPCs', () => {
  const migration = read('supabase/migrations/20261207100000_flutterwave_only_customer_checkout.sql');
  assert.ok(migration.includes("new.payment_method is distinct from 'flutterwave'"));
  assert.ok(migration.includes("new.payment_provider is distinct from 'flutterwave'"));
  assert.ok(migration.includes('revoke all on function public.verify_manual_transfer_payment'));
  assert.ok(migration.includes('revoke all on function public.reject_manual_transfer_payment'));
});
