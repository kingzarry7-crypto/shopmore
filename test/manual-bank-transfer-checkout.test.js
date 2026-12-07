const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');

test('customer checkout and order history expose only Flutterwave hosted payment', () => {
  const html = read('index.html');
  assert.doesNotMatch(html, /showManualTransfer|startOpay|showOpay|data-manual-transfer|paymentReference|transfer-reference-form|OPay|PalmPay|sm-transfer-list|sm-wallet-mark/i);
  assert.match(html, /Secure payment with Flutterwave/);
  assert.match(html, /Flutterwave’s secure hosted page/);
});

test('legacy OPay endpoints are disabled and not routed by the Railway server', () => {
  const server = read('server.js');
  for (const route of ['/api/opay/create', '/api/opay/status', '/api/opay/callback']) {
    assert.doesNotMatch(server, new RegExp(route.replaceAll('/', '\\\\/')));
  }
  for (const file of ['api/opay/create.js', 'api/opay/status.js', 'api/opay/callback.js']) {
    assert.match(read(file), /json\\(res, 410/);
    assert.match(read(file), /Complete customer checkout through Flutterwave only/);
    assert.doesNotMatch(read(file), /OPay manual checkout|PalmPay manual checkout/i);
  }
});

test('database migration rejects non-Flutterwave new orders and disables manual approval RPCs', () => {
  const migration = read('supabase/migrations/20261207100000_flutterwave_only_customer_checkout.sql');
  assert.match(migration, /new\\.payment_method is distinct from 'flutterwave'/);
  assert.match(migration, /new\\.payment_provider is distinct from 'flutterwave'/);
  assert.match(migration, /revoke all on function public\\.verify_manual_transfer_payment/);
  assert.match(migration, /revoke all on function public\\.reject_manual_transfer_payment/);
});
