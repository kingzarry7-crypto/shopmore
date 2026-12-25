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
test('homepage uses a rotating gadget advertising hero with matching controls', () => {
  const heroStart = html.indexOf('function gadgetAdvertisingHeroMarkup(source)');
  const heroEnd = html.indexOf('\nfunction home()', heroStart);
  assert.ok(heroStart >= 0 && heroEnd > heroStart, 'gadget advertising hero renderer exists');
  const hero = html.slice(heroStart, heroEnd);
  const homeStart = html.indexOf('function home(){');
  const homeEnd = html.indexOf('\nfunction ', homeStart + 1);
  assert.notEqual(homeStart, -1, 'homepage renderer exists');
  const home = html.slice(homeStart, homeEnd === -1 ? html.length : homeEnd);
  assert.match(home, /gadgetAdvertisingHeroMarkup\(products\)/);
  assert.match(hero, /class="shopmore-gadget-ad-slider"/);
  assert.match(hero, /class="shopmore-gadget-ad-slide/);
  assert.match(hero, /hero-prev/);
  assert.match(hero, /hero-next/);
  assert.match(hero, /hero-dot/);
  assert.match(hero, /Phones made for your everyday/);
  assert.match(hero, /Sound better\. Go further\./);
  assert.match(hero, /Smart upgrades\. Better days\./);
  assert.match(hero, /category=Phones%20%26%20Accessories/);
  assert.match(hero, /flashDealCampaign\(p\)/);
  assert.match(html, /function initHeroSlider\(\)\{[\s\S]*?shopmore-gadget-ad-slider/);
  assert.doesNotMatch(home, /promotionShowcaseMarkup\(products\)/);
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
  assert.match(html, /content:"Shop\\\\A More\\\\A Live Better"/);
  assert.match(styles, /@media\s*\(max-width:767px\)[\s\S]*?\.sm-account-edit\{[^}]*font-size:10px/);
  assert.match(styles, /@media\s*\(max-width:767px\)[\s\S]*?\.sm-account-profile:after\{[^}]*bottom:/);
});


test('mobile footer keeps the approved two-column layout with recognizable SVG icons and straight address alignment', () => {
  const footerStart = html.indexOf('<footer class="lux-footer">');
  const footerEnd = html.indexOf('</footer>', footerStart);
  assert.ok(footerStart >= 0 && footerEnd > footerStart, 'storefront footer exists');
  const footer = html.slice(footerStart, footerEnd);
  // The approved compact footer no longer renders the old Shop/Company icon menu.
  // Assert the current two-column brand/location layout and the three-part trust row.
  assert.match(footer, /class="footer-brand"/);
  assert.match(footer, /class="footer-visit-column"/);
  assert.match(footer, /class="footer-icon-pin"/);
  assert.match(footer, /class="footer-icon-globe"/);
  assert.match(footer, /class="footer-location-copy"/);
  assert.match(footer, /class="footer-location-link"/);
  assert.match(footer, /class="footer-address-link"/);
  assert.match(footer, /class="footer-copyright-brand"/);
  assert.match(footer, /class="footer-security-line"/);
  assert.match(footer, /class="[^"]*\bfooter-flutterwave-line\b[^"]*"/);
  assert.match(footer, /Secured by <strong>ShopMore\.best<\/strong>/);
  assert.match(footer, /Payment secured by <strong>Flutterwave<\/strong>/);
  assert.match(html, /shopmore-footer-two-column-v1/);
  assert.match(html, /grid-template-columns:\s*repeat\(2,\s*minmax\(0,\s*1fr\)\)/);
  assert.match(css, /grid-template-columns:minmax\(0,1fr\) minmax\(0,1fr\) minmax\(0,1\.25fr\)!important/);
});
