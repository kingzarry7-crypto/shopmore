const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');

test('ShopMore has branded app information, Flutterwave payment information and notification pages', () => {
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  for (const route of ['app-info', 'payment-info', 'notifications']) {
    assert.ok(html.includes('"' + route + '"'), 'missing parsed route ' + route);
    assert.match(html, new RegExp('route.route==="' + route + '"'));
  }
  assert.match(html, /Shop smarter\\. Live better\\./);
  assert.match(html, /Powered by Flutterwave/);
  assert.match(html, /ATM\\/debit card or bank transfer/);
  assert.match(html, /Flutterwave independently verifies/);
  assert.doesNotMatch(html, /OPay|PalmPay|sm-payment-brand|sm-transfer-list|sm-wallet-mark/i);
  assert.match(html, /src="\\/assets\\/shop-more-mark\\.svg" alt="ShopMore logo"/);
  assert.match(html, /sm-about-hero>p\\{color:#f4f0e7!important/);
  assert.match(html, /sm-about-hero h1\\{color:#fff!important/);
  for (const preference of ['promotions', 'orderUpdates', 'chatMessages', 'activitySharing']) {
    assert.ok(html.includes('data-setting-pref="' + preference + '"'), 'missing preference ' + preference);
  }
  assert.ok(html.includes('["avatarSharing","Profile photo and username"'), 'missing avatar-sharing notification row');
  assert.ok(html.includes('prefs.avatarSharing===true'), 'avatar sharing must default to off');
  assert.match(html, /data-enable-customer-push/);
  assert.match(html, /Email and SMS alerts/);
  assert.match(html, /Not connected/);
  assert.match(html, /window\\.shopMoreEnablePush\\(enableCustomerPush\\)/);
  assert.match(html, /sm-safe-check/);
  assert.match(html, /background:#16a34a/);
});

\nconst test2 = 'keep remaining preference API and About-page coverage in their existing dedicated test files';
\n