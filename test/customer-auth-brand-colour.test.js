const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

test('customer login and signup controls share one consistent ShopMore brand colour', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  const styles = html.slice(html.indexOf('<style id="shopmore-auth-colours">'));
  assert.ok(styles.includes('--auth-brand:#15803d'), 'auth palette should use the single ShopMore green');
  assert.match(styles, /\.auth-tab\.active[^}]*background:var\(--auth-brand\)[^}]*color:#fff/);
  assert.match(styles, /\.auth-method button\.active[^}]*background:var\(--auth-brand\)[^}]*border-color:var\(--auth-brand\)[^}]*color:#fff/);
  assert.match(styles, /\.link-btn[^}]*color:var\(--auth-brand\)/);
  assert.match(styles, /\.auth-note[^}]*background:var\(--auth-brand-soft\)[^}]*border:1px solid var\(--auth-brand-border\)/);
  assert.match(styles, /#auth-marketing\s*\{[^}]*accent-color:var\(--auth-brand\)/);
});


test('storefront and admin use dark surfaces instead of unintended white panels', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  const premium = fs.readFileSync(path.join(__dirname, '..', 'assets', 'premium.css'), 'utf8');
  const admin = fs.readFileSync(path.join(__dirname, '..', 'admin.html'), 'utf8');
  assert.match(html, /html,body\{background:#101013!important;color:#f3f1eb/);
  assert.match(html, /\.card,\.banner,\.info-hero,\.why-card[^}]*background:#1b1b20!important/);
  assert.match(premium, /html,body\{background:#101013!important;color:#f3f1eb/);
  assert.match(premium, /\.checkout-card,\.checkout-summary-card[^}]*background:#1b1b20!important/);
  assert.match(admin, /html,body\{background:#101013!important;color:#f3f1eb!important/);
  assert.match(admin, /\.stat,\.panel,\.auth[^}]*background:#1b1b20!important/);
});
