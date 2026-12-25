const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const storefront = fs.readFileSync(path.join(__dirname, '../index.html'), 'utf8');
const supportCss = fs.readFileSync(path.join(__dirname, '../support-chat.css'), 'utf8');

test('homepage shell places the hero after the shared header and keeps campaign panels below the category navigation', () => {
  assert.ok(storefront.includes('</header><div id="shopmore-dynamic-header-clearance" aria-hidden="true"></div><div class="lux-menu-backdrop"'));
  assert.ok(storefront.includes('<aside class="lux-menu-drawer"'));
  assert.ok(storefront.includes('<main id="view">'));
  const homeStart = storefront.indexOf('function home()');
  const homeEnd = storefront.indexOf('\nfunction ', homeStart + 10);
  const home = storefront.slice(homeStart, homeEnd);
  const gadgetHeroAt = home.indexOf('gadgetAdvertisingHeroMarkup(products)');
  const categoriesAt = home.indexOf('<section class="lux-categories"');
  const flashAt = home.indexOf("flashDealShelfMarkup(products,'home')");
  const trustAt = home.indexOf('<section class="lux-trust');
  assert.ok(gadgetHeroAt >= 0 && categoriesAt > gadgetHeroAt, 'gadget advertising hero precedes category navigation');
  assert.ok(flashAt > categoriesAt && flashAt < trustAt, 'Flash Sale remains in normal homepage flow before the trust strip');
  assert.doesNotMatch(home, /promotionShowcaseMarkup\(products\)/, 'old long-title promotion cards are not duplicated below the hero');
  assert.match(storefront, /function gadgetAdvertisingHeroMarkup\(source\)/);
  assert.match(storefront, /class="shopmore-gadget-ad-slider"/);
  assert.match(storefront, /flashDealCampaign\(p\)/);
});

test('final homepage layout rule removes every top offset from the first hero section', () => {
  const start = storefront.indexOf('<style id="shopmore-homepage-header-hero-layout">');
  const end = storefront.indexOf('</style>', start);
  assert.ok(start >= 0 && end > start, 'final homepage layout stylesheet exists');
  const css = storefront.slice(start, end);
  assert.match(css, /#app>#view\{[\s\S]*?margin:0!important;[\s\S]*?padding:0!important/);
  assert.match(css, /#app>#view>\.shopmore-gadget-ad-wrap:first-child\{[\s\S]*?margin:0!important;[\s\S]*?padding:0!important/);
  assert.match(css, /#app>#view>\.shopmore-gadget-ad-wrap:first-child[\s\S]*?\.shopmore-gadget-ad-slider\{\s*margin-block-start:0!important/);
});

test('menu backdrop and drawer cannot create an empty block between header and homepage', () => {
  const start = storefront.indexOf('<style id="shopmore-homepage-header-hero-layout">');
  const end = storefront.indexOf('</style>', start);
  const css = storefront.slice(start, end);
  assert.match(css, /#app>\.lux-menu-backdrop\[hidden\]\{display:none!important\}/);
  assert.match(css, /#app>\.lux-menu-drawer\{[\s\S]*?position:fixed!important/);
  assert.match(storefront, /id="shopmore-dynamic-header-clearance"/);
  assert.match(storefront, /new ResizeObserver\(schedule\)/);
  assert.match(storefront, /getBoundingClientRect\(\)\.height/);
  assert.match(storefront, /view\.style\.setProperty\('--shopmore-header-height'/);
});

test('desktop header stays in flow and mobile header uses measured clearance', () => {
  const start = storefront.indexOf('<style id="shopmore-homepage-header-hero-layout">');
  const end = storefront.indexOf('</style>', start);
  const css = storefront.slice(start, end);
  assert.match(css, /#app>\.lux-header\{[\s\S]*?position:static!important/);
  const desktopHeaderRule = css.match(/#app>\.lux-header\{[^}]*\}/)?.[0] || '';
  assert.match(desktopHeaderRule, /position:\s*static!important/);
  const mobileHeaderRule = css.match(/@media\(max-width:767px\)\{[\s\S]*?#app>\.lux-header\{[^}]*\}/)?.[0] || '';
  assert.match(mobileHeaderRule, /position:fixed!important/);
  assert.doesNotMatch(desktopHeaderRule, /position:\s*(?:fixed|sticky)/);
  assert.doesNotMatch(css, /height:\s*140px|padding-top:\s*140px|margin-top:\s*140px/);
});

test('homepage and support launcher retain mobile width, safe-area, and bottom-nav guards', () => {
  assert.match(storefront, /html,body\{margin:0;padding:0;width:100%;max-width:100%;overflow-x:hidden/);
  assert.match(storefront, /#app\{overflow-x:clip\}/);
  assert.match(storefront, /img\{max-width:100%;height:auto\}/);
  assert.match(supportCss, /bottom:calc\(var\(--nav-h,54px\) \+ env\(safe-area-inset-bottom,0px\) \+ 44px\)!important/);
});


test('account profile edit action is a compact text link without a pill panel', () => {
  const start = storefront.indexOf('<style id="shopmore-account-edit-link-compact-v1">');
  const end = storefront.indexOf('</style>', start);
  assert.ok(start >= 0 && end > start, 'compact edit profile styles must be present');
  const css = storefront.slice(start, end);
  assert.match(css, /\.sm-account-edit\{[^}]*font-size:13px!important/);
  assert.match(css, /background:transparent!important/);
  assert.match(css, /border:0!important/);
  assert.match(css, /box-shadow:none!important/);
});
