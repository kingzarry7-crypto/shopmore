const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const html = fs.readFileSync('index.html', 'utf8');
const css = fs.readFileSync('assets/premium.css', 'utf8');

test('logged-out account renders the ShopMore welcome and browse experience', () => {
  assert.match(html, /function guestWelcomePage\(\)/);
  assert.match(html, /function account\(\)\{if\(!profile\)return guestWelcomePage\(\)/);
  for (const label of ['Shop More,', 'Live Better', 'Sign in \/ Create account', 'Track orders', 'Save favourites', 'Faster checkout', 'Exclusive offers', 'You can still browse', 'Flash Sale', 'All categories', 'Shipping information', 'Need Help?', 'More Information']) {
    assert.ok(html.includes(label), 'missing guest welcome content: ' + label);
  }
  assert.match(html, /data-login/);
});

test('guest account header and bottom navigation use the reference mobile layout', () => {
  assert.match(css, /\.shopmore-account-route \.lux-actions\{display:none!important\}/);
  assert.match(css, /\.shopmore-account-route \.lux-search\{grid-column:1\/-1;grid-row:2/);
  assert.match(css, /\.shopmore-account-route \.lux-mobile-nav\{grid-template-columns:repeat\(5,minmax\(0,1fr\)\)!important/);
  assert.match(css, /\.guest-welcome-hero/);
  assert.match(css, /\.guest-benefit-grid/);
  assert.match(css, /\.guest-trust-strip/);
});
