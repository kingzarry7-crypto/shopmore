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
  const headerEnd = html.indexOf('</header><div class="promo"');
  assert.ok(headerEnd >= 0, 'shared header is followed by promotion ticker');
  assert.ok(html.includes("function home(){return '<section class=\"hero hero-banner\">"), 'homepage hero remains the home template content');
  assert.ok(html.includes('december-slap-sale.css'));
});

test('December slap animation uses the live campaign discount and countdown', () => {
  const ticker = fs.readFileSync(path.join(root, 'assets', 'promotion-countdown.js'), 'utf8');
  const animation = fs.readFileSync(path.join(root, 'assets', 'december-slap-sale.css'), 'utf8');
  assert.match(ticker, /promo-slap-scene/);
  assert.match(ticker, /promo-slap-hand/);
  assert.match(ticker, /promo-cash/);
  assert.ok(ticker.includes('Number(p.discount_value)'));
  assert.match(ticker, /data-promo-countdown/);
  assert.match(animation, /shopmoreSlapHand/);
  assert.match(animation, /shopmoreCashDrop/);
  assert.match(animation, /prefers-reduced-motion/);
});

// Regression coverage for the shared top-of-page December promotion.
