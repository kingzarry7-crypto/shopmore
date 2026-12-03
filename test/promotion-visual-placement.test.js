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

test('slap-sale scene visibly depicts a clothed rear-view target, contacting hand and falling cash', () => {
  assert.ok(ticker.includes('promo-slap-target'), 'scene must include the rear-view clothed target');
  assert.ok(ticker.includes('promo-slap-hand'), 'scene must include the animated hand');
  assert.ok(ticker.includes('promo-slap-impact'), 'scene must show contact impact');
  assert.ok(ticker.includes('promo-cash'), 'scene must animate money falling after impact');
  assert.ok(css.includes('@keyframes shopmoreSlapHand'));
  assert.ok(css.includes('@keyframes shopmoreCashDrop'));
});

test('promotion message, configured discount and countdown remain readable on mobile', () => {
  assert.ok(ticker.includes('Number(p.discount_value)'), 'discount must use the configured promotion value');
  assert.ok(ticker.includes('DISCOUNT APPLIED AUTOMATICALLY AT CHECKOUT'));
  assert.ok(css.includes('.promo-message'));
  assert.ok(css.includes('.promo-countdown strong'));
  assert.ok(css.includes('@media(max-width:620px)'));
  assert.ok(css.includes('color:#fff'));
  assert.ok(css.includes('text-shadow'));
});

test('discount breathing animation remains enabled unless the device requests reduced motion', () => {
  assert.ok(css.includes('@keyframes shopmoreDiscountBreath'));
  assert.ok(css.includes('.promo.has-promotion [data-promo-countdown]'));
  assert.ok(css.includes('@media(prefers-reduced-motion:reduce)'));
});
