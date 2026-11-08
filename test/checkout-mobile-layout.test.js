const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const css = fs.readFileSync(path.join(root, 'assets/premium.css'), 'utf8');

test('checkout route disables the mobile navigation spacer and overlay', () => {
  assert.match(html, /classList\.toggle\("shopmore-checkout-route",route\.route==="checkout"\)/);
  assert.match(css, /body\.shopmore-checkout-route\{padding-bottom:0!important\}/);
  assert.match(css, /body\.shopmore-checkout-route \.lux-mobile-nav\{display:none!important\}/);
});

test('checkout navigation avoids animated scroll jumps and disables scroll anchoring', () => {
  assert.match(html, /document\.documentElement\.style\.scrollBehavior="auto"/);
  assert.match(html, /if\(route\.route==="checkout"\)window\.scrollTo\(0,0\)/);
  assert.match(css, /html\.shopmore-checkout-route,\s*body\.shopmore-checkout-route\{scroll-behavior:auto!important;overflow-anchor:none!important\}/);
});
