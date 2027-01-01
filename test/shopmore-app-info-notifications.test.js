const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');

test('ShopMore has branded app information, payment information and notification pages', () => {
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  for (const route of ['app-info', 'payment-info', 'notifications']) {
    assert.ok(html.includes('"' + route + '"'), 'missing parsed route ' + route);
    assert.match(html, new RegExp('route.route==="' + route + '"'));
  }
  assert.match(html, /Shop smarter\. Live better\./);
  assert.match(html, /Powered by Flutterwave/);
  assert.match(html, /src="\/assets\/shopmore-owner-logo\.png" alt="ShopMore logo"/);
  const paymentStart = html.indexOf('function paymentInfoPage()');
  const paymentEnd = html.indexOf('function notificationsPage()', paymentStart);
  assert.ok(paymentStart >= 0 && paymentEnd > paymentStart, 'payment information renderer should exist');
  const paymentInfo = html.slice(paymentStart, paymentEnd);
  assert.match(paymentInfo, /Powered by Flutterwave/);
  assert.ok(paymentInfo.includes('ATM/debit card or bank transfer'));
  assert.match(paymentInfo, /Flutterwave independently confirms/);
  assert.doesNotMatch(paymentInfo, /OPay|PalmPay|manual transfer|sm-payment-brand|VISA|Mastercard|Verve/i);
  assert.doesNotMatch(html, /sm-payment-brand|sm-payment-grid|sm-transfer-list|sm-wallet-mark/i);
  assert.match(html, /sm-about-hero>p\{color:#f4f0e7!important/);
  assert.match(html, /sm-about-hero h1\{color:#fff!important/);
  for (const preference of ['promotions', 'orderUpdates', 'chatMessages', 'activitySharing']) {
    assert.ok(html.includes('data-setting-pref="' + preference + '"'), 'missing preference ' + preference);
  }
  // Avatar sharing is rendered from the notification rows array, so its
  // attribute is assembled at runtime rather than appearing as a literal.
  assert.ok(html.includes('["avatarSharing","Profile photo and username"'), 'missing avatar-sharing notification row');
  assert.ok(html.includes('prefs.avatarSharing===true'), 'avatar sharing must default to off');
  assert.match(html, /data-enable-customer-push/);
  assert.match(html, /Email and SMS alerts/);
  assert.match(html, /Not connected/);
  assert.match(html, /window\.shopMoreEnablePush\(enableCustomerPush\)/);
  assert.match(html, /sm-safe-check/);
  assert.match(html, /background:#16a34a/);
});

test('preference API validates and persists the supported customer preference switches', () => {
  const api = fs.readFileSync(path.join(root, 'api/preferences.js'), 'utf8');
  for (const key of ['orderUpdates', 'chatMessages', 'activitySharing', 'avatarSharing']) {
    assert.ok(api.includes("'" + key + "'"), 'missing API preference ' + key);
  }
  assert.match(api, /typeof supplied\[key\] !== 'boolean'/);
  assert.match(api, /updates\.preferences\[key\] = supplied\[key\]/);
  assert.match(api, /avatarSharing: false/);
  assert.match(api, /function preferenceResponse\(source, marketingOptIn\)/);
  assert.match(api, /return \{ \.\.\.preferences, preferences, marketingOptIn: Boolean\(marketingOptIn\) \}/);
  assert.match(api, /typeof preferences\[key\] !== 'boolean'/);
  assert.ok(api.includes('preferenceResponse(session.profile?.preferences, session.profile?.marketing_opt_in)'), 'GET must return normalized customer preferences');
  assert.match(api, /marketing_opt_in/);
  const migration = fs.readFileSync(path.join(root, 'supabase', 'migrations', '202612010002_customer_preference_defaults.sql'), 'utf8');
  assert.match(migration, /ALTER COLUMN preferences SET DEFAULT/);
  assert.match(migration, /'avatarSharing'/);
  assert.match(migration, /UPDATE public\.profiles/);
  assert.match(migration, /'false'::jsonb/);
});

test('About Us page has original ShopMore story, shipping clarity, strengths and values', () => {
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  for (const phrase of ['What does ShopMore mean?', 'Where do products ship from?', 'What we\'re building', 'Our values', 'Empowerment', 'Inclusion', 'Integrity', 'Responsibility', 'Contact us']) {
    assert.ok(html.includes(phrase), 'missing About Us content: ' + phrase);
  }
  assert.match(html, /dispatch locations and delivery timelines can vary by seller and item/i);
  assert.ok(!html.includes('\\\\nfunction about(){'), 'literal escaped newline must not precede about()');
});

test('signed-in settings page exposes a working payments destination and chat messages preference', () => {
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const start = html.indexOf('function settingsPage(){');
  const end = html.indexOf('\nfunction ', start + 10);
  assert.ok(start >= 0 && end > start, 'settingsPage function must exist');
  const settings = html.slice(start, end);
  assert.match(settings, /<a class="settings-row" href="#\/payment-info">/);
  assert.doesNotMatch(settings, /href="#\/payment-info" data-settings-action="payments"/, "payment information must not open a second modal before navigation");
  assert.match(settings, /data-setting-pref="chatMessages"/);
  assert.match(settings, /data-setting-pref="activitySharing"/);
});


test('footer shows a real lock icon, ShopMore.best security text and Flutterwave payment mark below copyright', () => {
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const footerStart = html.indexOf('<div class="footer-bottom shopmore-footer-trust-row-v3"');
  const footerEnd = html.indexOf('</div></footer>', footerStart);
  assert.ok(footerStart >= 0 && footerEnd > footerStart, 'footer bottom must exist');
  const footer = html.slice(footerStart, footerEnd);
  assert.ok(footer.includes("© '+new Date().getFullYear()+' ShopMore<br>All rights reserved."), 'footer copyright year is generated from the current year');
  assert.match(footer, /<svg class="footer-trust-shield"[^>]*stroke="currentColor"/);

  assert.match(footer, /Secured by<br><strong>ShopMore<\/strong>/);
  assert.ok(footer.includes('src="/assets/flutterwave-icon.svg?v=20261209-footer-icon"'), 'Footer should contain the compact Flutterwave brand icon');
  assert.match(footer, /Payments Secured by<br><strong>Flutterwave<\/strong>/);
  assert.match(html, /shopmore-footer-trust-row-v3/);
  assert.ok(fs.existsSync(path.join(root, 'assets', 'flutterwave-icon.svg')), 'official Flutterwave brand icon must be served locally');
});


test('product page presents compact shipping information and branded payment methods', () => {
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const css = fs.readFileSync(path.join(root, 'assets', 'product-detail.css'), 'utf8');
  assert.match(html, /class="shopmore-product-payment-methods"/);
  assert.ok(html.includes('src="/assets/flutterwave-icon.svg?v=20261209-footer-icon"'), 'product payment panel must use the locally hosted Flutterwave brand icon');
  assert.ok(fs.existsSync(path.join(root, 'assets', 'flutterwave-icon.svg')), 'product payment icon asset must exist locally');
  assert.match(html, /shopmore-pay-visa/);
  assert.match(html, /shopmore-pay-mastercard/);
  assert.match(html, /shopmore-pay-verve/);
  assert.match(html, /shopmore-pay-atm/);
  assert.match(html, /shopmore-pay-bank/);
  assert.match(css, /Compact product shipping and payment reassurance/);
  assert.match(css, /shopmore-delivery-information-icon[\s\S]*?width:32px!important/);
  assert.match(css, /shopmore-product-payment-networks/);
});
