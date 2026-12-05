'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const showcase = fs.readFileSync(path.join(root, 'assets', 'promotions-showcase.js'), 'utf8');

test('the December slap-and-money-drop popup is fully removed from the storefront', () => {
  assert.doesNotMatch(html, /class="promo"\s+role="region"/);
  assert.doesNotMatch(html, /promotion-countdown\.js|floating-promo\.(?:js|css)|december-slap-sale\.css/);
  assert.doesNotMatch(html, /sm-promo-toolbar|sm-promo-drag|promo-slap-scene|promo-cash|promo-note/);
  assert.doesNotMatch(html, /shopmore-remove-december-money-drop-promo/);
});

test('regular configured promotion cards remain available without the removed popup', () => {
  assert.ok(html.includes('/assets/promotions-showcase.js'));
  assert.ok(html.includes('id="shopmore-promotions"'));
  assert.ok(html.includes('id="shopmore-promotion-grid"'));
  assert.ok(showcase.includes("fetch('/api/promotions'"));
  assert.ok(showcase.includes('function activeRows(rows)'));
  assert.ok(showcase.includes('shopmore-promo-card'));
});

test('promotion cards use active campaign dates and product eligibility', () => {
  assert.ok(showcase.includes('Number(p.discount_value)>0'));
  assert.ok(showcase.includes('Date.parse(p.ends_at)'));
  assert.ok(showcase.includes('function productEligible'));
  assert.ok(showcase.includes('function renderProductPromotions'));
  assert.ok(showcase.includes('data-promo-end='));
});

test('the regular promotion shelf collapses when no active offers are returned', () => {
  assert.ok(showcase.includes('if(!rows.length){section.hidden=true;return;}'));
  assert.ok(showcase.includes("catch(error){section.hidden=true;section.dataset.loaded='false'}"));
});
