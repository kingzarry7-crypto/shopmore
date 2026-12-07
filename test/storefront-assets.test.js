const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const css = fs.readFileSync(path.join(root, 'assets/premium.css'), 'utf8');

test('premium stylesheet is loaded without replacing storefront behavior', () => {
  assert.match(html, /href="\/assets\/premium\.css(?:\?[^"]*)?"/);
  assert.match(html, /function parse\(\)/);
  assert.match(html, /function placeOrder\(form\)/);
  assert.match(html, /id="app"/);
  assert.match(html, /data-add/);
});

test('premium design includes responsive, accessible storefront states', () => {
  assert.match(css, /\.hero-slider/);
  assert.match(css, /\.card:hover/);
  assert.match(css, /:focus-visible/);
  assert.match(css, /prefers-reduced-motion/);
  assert.match(css, /max-width:640px/);
  assert.match(css, /\.footer-grid/);
});
test('homepage includes six rotating shopping-photo hero promotions with matching controls', () => {
  const start = html.indexOf('function home(){');
  const end = html.indexOf('\nfunction ', start + 1);
  assert.notEqual(start, -1, 'homepage renderer exists');
  const home = html.slice(start, end === -1 ? html.length : end);
  assert.match(home, /class="hero hero-banner"/);
  assert.match(home, /class="container hero-slider"/);
  assert.match(home, /class="hero-slide active"/);
  assert.match(home, /class="hero-photo photo-one"/);
  assert.match(home, /class="sm-liquid-headline">More to Love\. More to Discover\.<\/h1>/);
  assert.match(home, /hero-prev/);
  assert.match(home, /hero-next/);
  assert.equal((home.match(/class="hero-slide(?: active)?"/g) || []).length, 6);
  assert.equal((home.match(/class="hero-dot(?: active)?"/g) || []).length, 6);
  assert.match(home, /photo-four/);
  assert.match(home, /photo-five/);
  assert.match(home, /photo-six/);
  assert.match(home, /loading="lazy" decoding="async"/);
  assert.match(home, /category=Phones%20%26%20Accessories/);
  assert.match(home, /category=Kitchen%20%26%20Dining/);
  assert.match(home, /category=Baby%20%26%20Kids/);
  assert.doesNotMatch(home, /class="lux-hero"/);
});

test('product details use a concise description preview with native show more control', () => {
  assert.match(html, /product-description-preview/);
  assert.match(html, /product-description-more/);
  assert.match(html, /Show more/);
  assert.match(html, /Show less/);
});
test('premium motion includes touch-friendly entrance animations without scroll-timeline support', () => {
  assert.match(css, /shopmoreCardEnter/);
  assert.match(css, /\.products \.card\{animation:shopmoreCardEnter/);
  assert.match(css, /prefers-reduced-motion:no-preference/);
});

test('hash navigation returns the customer to the top of the newly rendered page', () => {
  assert.match(html, /window\.addEventListener\("hashchange",function\(\)\{closeModal\(\);render\(false\)\}\)/);
});

test('synchronous route-render failures produce a visible recovery page', () => {
  const start = html.indexOf('function render(scroll){');
  const end = html.indexOf('\nvar abandonedCartSyncKey', start);
  assert.notEqual(start, -1, 'route renderer exists');
  const render = html.slice(start, end);
  assert.match(render, /try\s*\{/);
  assert.match(render, /route rendering failed/);
  assert.match(render, /This page could not be loaded/);
});


test('homepage renders before authentication initialization finishes and referral signup waits for startup rendering', () => {
  assert.match(html, /if\(route\.route==="home"\)\{var cachedHomeProducts=readCachedProducts\(\);[\s\S]*?render\(true\);loadProducts\(\)\.then\(function\(\)\{render\(false\)\}\)\}else\{render\(true\)\}Promise\.all\(\[config\(\),loadProducts\(\)\]\)\.then\(function\(\)\{render\(false\);if\(route\.route==="account"\)render\(false\);/);
  assert.match(html, /var referralParams=new URLSearchParams\(location\.search\|\|""\)/);
  assert.match(html, /requestAnimationFrame\(function\(\)\{loginModal\(\)\}\)/);
  assert.match(html, /loadProducts\(\)\.then\(function\(\)\{var params=new URLSearchParams\(location\.search\)/);

});

test('account profile keeps the Edit profile action compact and the brand slogan clear at every breakpoint', () => {
  const start = html.indexOf('<style id="shopmore-account-profile-clarity-v1">');
  const end = html.indexOf('</style>', start);
  assert.notEqual(start, -1, 'dedicated account profile clarity overrides exist');
  const styles = html.slice(start, end);
  assert.match(styles, /\.sm-account-edit\{[^}]*font-size:11px/);
  assert.match(styles, /\.sm-account-profile:after\{[^}]*Shop\\\\A More\\\\A Live Better/);
  assert.match(styles, /@media\s*\(max-width:767px\)[\s\S]*?\.sm-account-edit\{[^}]*font-size:10px/);
  assert.match(styles, /@media\s*\(max-width:767px\)[\s\S]*?\.sm-account-profile:after\{[^}]*bottom:/);
});
