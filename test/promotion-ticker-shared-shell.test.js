'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const showcase = fs.readFileSync(path.join(root, 'assets', 'promotions-showcase.js'), 'utf8');

test('the removed December ticker is absent from the homepage and shared shell', () => {
  const shellStart = html.indexOf('function shell(view)');
  const shell = html.slice(shellStart, html.indexOf('\nfunction ', shellStart + 10));
  const homeStart = html.indexOf('function home()');
  const home = html.slice(homeStart, html.indexOf('\nfunction ', homeStart + 10));
  assert.ok(!shell.includes('class="promo"'));
  assert.ok(!home.includes('class="promo"'));
  assert.doesNotMatch(html, /promotion-countdown\.js|floating-promo\.(?:js|css)|december-slap-sale\.css/);
});

test('the gadget advertising hero replaces the old homepage promotion card row', () => {
  const homeStart = html.indexOf('function home()');
  const home = html.slice(homeStart, html.indexOf('\nfunction ', homeStart + 10));
  const categoriesAt = home.indexOf('<section class="lux-categories"');
  const heroAt = home.indexOf('gadgetAdvertisingHeroMarkup(products)');
  const flashAt = home.indexOf("flashDealShelfMarkup(products,'home')");
  assert.ok(heroAt >= 0 && categoriesAt > heroAt && flashAt > categoriesAt);
  assert.doesNotMatch(home, /promotionShowcaseMarkup\(products\)/);
});

test('the promotion showcase handles SPA mounting and fetches only active offers', () => {
  assert.ok(showcase.includes('function activeRows(rows)'));
  assert.ok(showcase.includes('function watch()'));
  assert.ok(showcase.includes('new MutationObserver'));
  assert.ok(showcase.includes("fetch('/api/promotions'"));
  assert.ok(showcase.includes("if(!p||typeof p!=='object'||p.active===false)return false"));
});

test('promotion and product-offer countdowns use the real campaign end timestamp', () => {
  assert.ok(showcase.includes('function updateCountdowns()'));
  assert.ok(showcase.includes("Date.parse(end)-Date.now()"));
  assert.ok(showcase.includes('function renderProductPromotions()'));
  assert.ok(showcase.includes('data-promo-end='));
  assert.ok(showcase.includes('setInterval(updateCountdowns,1000)'));
});
