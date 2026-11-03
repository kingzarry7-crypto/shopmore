const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const css = fs.readFileSync(path.join(root, 'assets/premium.css'), 'utf8');

test('premium stylesheet is loaded without replacing storefront behavior', () => {
  assert.match(html, /href="\/assets\/premium\.css"/);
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
test('homepage restores the original realistic shopping-photo hero only', () => {
  const start = html.indexOf('function home(){');
  const end = html.indexOf('\nfunction ', start + 1);
  assert.notEqual(start, -1, 'homepage renderer exists');
  const home = html.slice(start, end === -1 ? html.length : end);
  assert.match(home, /class="hero hero-banner"/);
  assert.match(home, /class="container hero-slider"/);
  assert.match(home, /class="hero-slide active"/);
  assert.match(home, /class="hero-photo photo-one"/);
  assert.match(home, /Your weekends<br>are made for <b>shopping\.<\/b>/);
  assert.match(home, /hero-prev/);
  assert.match(home, /hero-next/);
  assert.equal((home.match(/class="hero-slide(?: active)?"/g) || []).length, 3);
  assert.doesNotMatch(home, /class="lux-hero"/);
});


test('header browse control opens an accessible drawer with real storefront destinations', () => {
  assert.match(html, /<button[^>]*class="lux-menu"[^>]*aria-controls="shopmore-navigation-drawer"[^>]*aria-expanded="false"/);
  assert.match(html, /id="shopmore-navigation-drawer"[^>]*role="dialog"[^>]*aria-modal="true"/);
  assert.match(html, /aria-label="ShopMore navigation"/);
  assert.match(html, /data-shopmore-menu-backdrop/);
  assert.match(html, /data-shopmore-menu-close[^>]*aria-label="Close navigation"/);
  for (const href of [
    '#/',
    '#/shop',
    '#/shop?category=Fashion',
    '#/shop?category=Electronics',
    '#/shop?category=Home',
    '#/shop?category=Beauty',
    '#/shop?category=Grocery',
    '#/account',
    '#/orders',
    '#/cart',
    '#/about',
    '#/contact',
    '#/why',
  ]) {
    assert.ok(html.includes(href), `menu route exists: ${href}`);
  }
  assert.match(html, /data-shopmore-menu-wishlist/);
  assert.match(html, /function openShopMoreMenu\(/);
  assert.match(html, /function closeShopMoreMenu\(/);
  assert.match(html, /data-shopmore-menu-wishlist[\s\S]*?showWishlist\(\)/);
  assert.match(html, /shopmore-navigation-drawer[\s\S]*?e\.key===["']Escape["']/);
  assert.match(html, /body\.style\.overflow/);
  assert.match(html, /prefers-reduced-motion:\s*reduce/);
});
