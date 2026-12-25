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
  assert.ok(script.includes("fetch('/api/promotions'"));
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
  assert.match(html, /id="product-promotion-offers"/);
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

test('homepage integrates active gadget campaigns into the advertising hero without duplicate offer cards', () => {
  const homeStart = html.indexOf('function home()');
  const homeEnd = html.indexOf('\nfunction ', homeStart + 10);
  const home = html.slice(homeStart, homeEnd);
  const hero = home.indexOf('gadgetAdvertisingHeroMarkup(products)');
  const categories = home.indexOf('<section class="lux-categories"');
  const flashSale = home.indexOf("flashDealShelfMarkup(products,'home')");
  const trust = home.indexOf('<section class="lux-trust');
  assert.ok(hero >= 0 && categories > hero && flashSale > categories && flashSale < trust);
  assert.doesNotMatch(home, /promotionShowcaseMarkup\(products\)/);
  assert.match(html, /function gadgetAdvertisingHeroMarkup\(source\)/);
  assert.match(html, /flashDealCampaign\(p\)/);
  assert.match(html, /shopmore-gadget-ad-discount/);
  assert.match(html, /shopmore-gadget-ad-art/);
  assert.doesNotMatch(home, /class="promo"/);
  const shellStart = html.indexOf('function shell(view)');
  const shell = html.slice(shellStart, html.indexOf('\nfunction ', shellStart + 10));
  assert.ok(!shell.includes('class="promo"'));
  assert.doesNotMatch(html, /promotion-countdown\.js/);
});

test('promotion API reports backend failures instead of returning a successful empty campaign list', () => {
  const api = fs.readFileSync(path.join(root, 'api', 'promotions.js'), 'utf8');
  assert.match(api, /json\(res, 503, \{ error:/);
  assert.match(api, /console\.error\('\[promotions\]/);
});


test('each gadget spotlight slide uses its own product category as the eyebrow label', () => {
  const start = html.indexOf('function gadgetAdvertisingHeroMarkup(source)');
  const end = html.indexOf('\nfunction legacyHeroMarkup()', start);
  const hero = html.slice(start, end);
  assert.match(hero, /kicker:\s*deal\s*\?\s*'ACTIVE GADGET OFFER'\s*:\s*String\(p\.category\s*\|\|\s*'GADGET SPOTLIGHT'\)\.toUpperCase\(\)/);
});
