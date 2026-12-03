const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const script = fs.readFileSync(path.join(root, 'assets', 'promotions-showcase.js'), 'utf8');
const styles = fs.readFileSync(path.join(root, 'assets', 'promotions-showcase.css'), 'utf8');

test('active campaigns render as a dedicated homepage promotion-card section', () => {
  assert.match(html, /id="shopmore-promotions"/);
  assert.match(html, /id="shopmore-promotion-grid"/);
  assert.match(html, /promotions-showcase\.css/);
  assert.match(html, /promotions-showcase\.js/);
  assert.match(script, /fetch\('\/api\/promotions'/);
  assert.match(script, /shopmore-promo-card/);
  assert.match(script, /Discount is applied automatically at checkout/);
});

test('promotion cards are responsive, animated, and respect reduced motion', () => {
  assert.match(styles, /grid-template-columns:repeat\(auto-fit/);
  assert.match(styles, /@keyframes shopmorePromoReveal/);
  assert.match(styles, /prefers-reduced-motion:\s*reduce/);
  assert.match(styles, /max-width:\s*620px/);
});

test('inactive or expired campaigns do not leave an empty promotion section visible', () => {
  assert.match(script, /end>now/);
  assert.match(script, /if\(!rows\.length\)\{section\.hidden=true;return;?\}/);
});

test('product detail includes a slot for promotions eligible for the selected product', () => {
  assert.match(html, /id=\"product-promotion-offers\"/);
  assert.match(script, /function renderProductPromotions/);
  assert.match(script, /function productEligible/);
  assert.match(script, /Auto-applied at checkout/);
  assert.match(script, /data-product-category/);
});

test('public promotion API returns targeting fields required to match product offers', () => {
  const api = fs.readFileSync(path.join(root, 'api', 'promotions.js'), 'utf8');
  assert.match(api, /categories,product_ids,minimum_subtotal/);
});

test('homepage and product promotions show live countdowns and animate percentage discounts', () => {
  assert.match(script, /data-promo-end/);
  assert.match(script, /setInterval\(updateCountdowns,1000\)/);
  assert.match(script, /product-promotion-countdown/);
  assert.match(script, /is-percentage/);
  assert.match(styles, /shopmorePercentPulse/);
  assert.match(styles, /shopmoreProductOfferFloat/);
  assert.match(styles, /min-height:126px/);
  assert.match(styles, /minmax\(min\(100%,245px\),300px\)/);
});


test('promotion ticker is mounted in the shared shell before the homepage hero', () => {
  assert.match(html, /<header class="lux-header"[\\s\\S]*?<\\/header><div class="promo" role="region" aria-label="Current promotion" aria-live="polite"><\\/div>/);
  assert.match(html, /function home\\(\\)\\{return '<section class="hero hero-banner">/);
});

test('promotion API reports backend failures instead of returning a successful empty campaign list', () => {
  const api = fs.readFileSync(path.join(root, 'api', 'promotions.js'), 'utf8');
  assert.match(api, /json\(res, 503, \{ error:/);
  assert.match(api, /console\.error\('\[promotions\]/);
});

  const ticker = fs.readFileSync(path.join(root, 'assets', 'promotion-countdown.js'), 'utf8');
  assert.ok(html.includes('function home(){return \'<div class="promo" role="region" aria-label="Current promotion"></div>'), 'homepage template includes promotion ticker');
  assert.ok(ticker.includes("document.querySelector('.promo')"));
