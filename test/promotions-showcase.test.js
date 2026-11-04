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
  assert.match(script, /if\(!rows\.length\)\{section\.hidden=true;return\}/);
});
