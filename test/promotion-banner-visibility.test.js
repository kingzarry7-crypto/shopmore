const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const script = fs.readFileSync(path.join(root, 'assets', 'promotion-countdown.js'), 'utf8');
const styles = fs.readFileSync(path.join(root, 'assets', 'december-slap-sale.css'), 'utf8');

test('active automatic promotions reveal a high-contrast photographic animated storefront banner', () => {
  assert.ok(styles.includes('#app .promo{display:none!important'), 'empty promotion placeholder must not occupy homepage space');
  assert.match(styles, /#app \.promo\.has-promotion\{[^}]*display:flex!important/, 'only an active promotion may reveal the banner');
  assert.ok(styles.includes('.promo-photo'));
  assert.ok(styles.includes('shopmorePhotoSlap'));
  assert.ok(styles.includes('shopmoreImpactFlash'));
  assert.ok(styles.includes('shopmoreMoneyFall'));
  assert.ok(script.includes("bar.classList.add('has-promotion')"));
  assert.ok(script.includes("bar.setAttribute('aria-label'"));
  assert.ok(html.includes('promotion-countdown.js'));
});

test('storefront announcement clears and collapses when no active promotions are returned', () => {
  assert.ok(script.includes("current=null;bar.classList.remove('has-promotion')"));
  assert.ok(styles.includes('#app .promo{display:none!important'), 'cleared banner must collapse instead of leaving a blank gap');
});

test('promotion placeholder stays collapsed while the API request is pending or unavailable', () => {
  assert.ok(styles.includes('#app .promo{display:none!important'), 'default state must be hidden before an active offer is confirmed');
  assert.ok(script.includes("bar.classList.add('has-promotion')"), 'successful active-offer response is the only reveal state');
});

test('ticker remains visible on small screens and reduced-motion devices retain the photographic campaign visual', () => {
  assert.ok(styles.includes('@media(prefers-reduced-motion:reduce)'));
  assert.ok(styles.includes('@media(max-width:620px)'));
  assert.ok(styles.includes('#app .promo-photo{transform:none!important}'));
  assert.ok(styles.includes('#app .promo-note,#app .promo-coin{display:none!important}'));
});
