'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const ticker = fs.readFileSync(path.join(root, 'assets', 'promotion-countdown.js'), 'utf8');
const css = fs.readFileSync(path.join(root, 'assets', 'december-slap-sale.css'), 'utf8');

test('homepage places the promotion directly after the hero, not in the shared header', () => {
  const shellStart = html.indexOf('function shell(view)');
  const shellEnd = html.indexOf('\nfunction ', shellStart + 10);
  const shell = html.slice(shellStart, shellEnd);
  const homeStart = html.indexOf('function home()');
  const homeEnd = html.indexOf('\nfunction ', homeStart + 10);
  const home = html.slice(homeStart, homeEnd);
  assert.ok(!shell.includes('class="promo"'), 'shared header must not place the promotion above the hero');
  const heroEnd = home.indexOf('</section>');
  const promoAt = home.indexOf('<div class="promo"');
  const trustAt = home.indexOf('<section class="lux-trust');
  assert.ok(heroEnd >= 0 && promoAt > heroEnd && promoAt < trustAt, 'promotion must be immediately below hero and before trust strip');
});

test('slap-sale scene uses a transparent cushion, striking hand, bounce and falling money', () => {
  assert.ok(ticker.includes('promo-slap-art'), 'scene must use inline transparent vector artwork');
  assert.ok(ticker.includes('slap-cushion'), 'scene must include the cushion character');
  assert.ok(ticker.includes('slap-hand'), 'scene must include the slapping hand');
  assert.ok(ticker.includes('slap-impact'), 'scene must show the impact burst');
  assert.ok(ticker.includes('radialGradient id=\\\"smCushionPink\\\"'), 'cushion should use dimensional soft pink shading');
  assert.ok(ticker.includes('feTurbulence'), 'cushion should have subtle fabric texture');
  assert.ok(!ticker.includes('q5-7 10 0'), 'cushion must not use cartoon facial features');
  assert.ok(ticker.includes('promo-note'), 'scene must animate falling banknotes');
  assert.ok(ticker.includes('promo-coin'), 'scene must animate falling coins');
  assert.ok(css.includes('@keyframes shopmoreCushionBounce'));
  assert.ok(css.includes('@keyframes shopmoreHandStrike'));
  assert.ok(css.includes('@keyframes shopmoreCashBurst'));
  assert.ok(css.includes('@keyframes shopmoreCoinBurst'));
  assert.ok(css.includes('background:transparent!important'));
});

test('promotion message, configured discount and countdown remain readable on mobile', () => {
  assert.ok(ticker.includes('Number(p.discount_value)'), 'discount must use the configured promotion value');
  assert.ok(ticker.includes('Discount applied automatically at checkout'));
  assert.ok(css.includes('.promo-message'));
  assert.ok(css.includes('.promo-countdown strong'));
  assert.ok(css.includes('@media(max-width:620px)'));
  assert.ok(css.includes('color:#202124!important'));
  assert.ok(css.includes('color:#4b5563!important'));
});

test('sale copy stays readable and motion respects reduced-motion preferences', () => {
  assert.ok(css.includes('#app .promo-discount'));
  assert.ok(css.includes('#app .promo [data-promo-countdown]'));
  assert.ok(css.includes('@keyframes shopmoreDiscountBreath'));
  assert.ok(css.includes('animation:shopmoreDiscountBreath 1.8s ease-in-out infinite!important'));
  assert.ok(css.includes('background:transparent!important;background-color:transparent!important;box-shadow:none!important;border:0!important;border-radius:0!important;padding:0!important'));
  assert.ok(css.includes('@media(prefers-reduced-motion:reduce)'));
  assert.ok(css.includes('#app .slap-cushion,#app .slap-hand,#app .slap-impact{animation:none!important}'));
});
