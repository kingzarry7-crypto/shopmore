'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const ticker = fs.readFileSync(path.join(root, 'assets', 'promotion-countdown.js'), 'utf8');
const css = fs.readFileSync(path.join(root, 'assets', 'december-slap-sale.css'), 'utf8');

test('promotion ticker is mounted directly below the homepage hero, not in the shared shell', () => {
  const shellStart = html.indexOf('function shell(view)');
  const shell = html.slice(shellStart, html.indexOf('\nfunction ', shellStart + 10));
  const homeStart = html.indexOf('function home()');
  const home = html.slice(homeStart, html.indexOf('\nfunction ', homeStart + 10));
  const heroEnd = home.indexOf('</section>');
  const tickerAt = home.indexOf('<div class="promo"');
  const trustAt = home.indexOf('<section class="lux-trust');
  assert.ok(!shell.includes('class="promo"'), 'other routes must not receive a header-level promotion bar');
  assert.ok(heroEnd >= 0 && tickerAt > heroEnd && tickerAt < trustAt);
  assert.ok(html.includes('december-slap-sale.css'));
  assert.equal((html.match(/class="promo" role="region"/g) || []).length, 1);
});

test('ticker waits for the SPA shared shell and does not abandon observation after a timeout', () => {
  assert.ok(ticker.includes("document.querySelector('.promo')"));
  assert.ok(ticker.includes('observer.observe(document.documentElement,{childList:true,subtree:true})'));
  assert.ok(!ticker.includes('setTimeout(function(){observer.disconnect()'), 'observer has no arbitrary timeout that can expire before SPA mount');
  assert.ok(ticker.includes("fetch('/api/promotions'"));
  assert.ok(ticker.includes('Promotions are temporarily unavailable'));
});

test('ticker shows the configured campaign value and actual end-time countdown', () => {
  assert.ok(ticker.includes('Number(p.discount_value)'));
  assert.ok(ticker.includes("Date.parse(current.ends_at)-Date.now()"));
  assert.ok(ticker.includes('setInterval(update,1000)'));
  assert.ok(ticker.includes('Number.isFinite(start)'));
  assert.ok(ticker.includes('Number.isFinite(end)'));
});

test('photographic slap-sale animation respects reduced-motion preferences and mobile layouts', () => {
  assert.ok(css.includes('@media(max-width:620px)'));
  assert.ok(css.includes('@media(prefers-reduced-motion:reduce)'));
  assert.ok(css.includes('shopmorePhotoSlap'));
  assert.ok(css.includes('shopmoreMoneyFall'));
  assert.ok(css.includes('#app .promo.has-promotion'));
});
