const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const html = fs.readFileSync(path.resolve(__dirname, '..', 'index.html'), 'utf8');
const premiumCss = fs.readFileSync(path.resolve(__dirname, '..', 'assets', 'premium.css'), 'utf8');
function styleBody(id) {
  const marker = '<style id="' + id + '">';
  const start = html.indexOf(marker);
  if (start < 0) return '';
  const bodyStart = start + marker.length;
  const end = html.indexOf('</style>', bodyStart);
  return end < 0 ? '' : html.slice(bodyStart, end);
}

test('homepage hero photos are visible after final layout overrides', () => {
  const repair = html.split('id="shopmore-hero-logo-header-checkout-repair"')[1] || '';
  assert.ok(repair, 'final hero/header repair stylesheet should exist');
  assert.match(repair, /\.hero-photo\s*\{[^}]*display:block!important/s);
  assert.match(repair, /\.hero-photo\s*\{[^}]*background-size:cover!important/s);
  assert.doesNotMatch(repair, /\.hero-photo\s*\{[^}]*display:none!important/s);
});

test('header logo uses a refreshed asset URL and explicit visible dimensions', () => {
  assert.match(html, /shopmore-owner-logo\.png\?v=20261207-owner-logo/);
  const repair = html.split('id="shopmore-hero-logo-header-checkout-repair"')[1] || '';
  assert.match(repair, /\.lux-brand \.header-logo-symbol[\s\S]*?display:block!important/);
  assert.match(repair, /\.lux-brand \.header-logo-symbol[\s\S]*?opacity:1!important/);
});

test('desktop and mobile header search positions have explicit grid placement', () => {
  const repair = html.split('id="shopmore-hero-logo-header-checkout-repair"')[1] || '';
  assert.match(repair, /@media\(min-width:768px\)[\s\S]*?\.lux-topbar>\.lux-search\{grid-column:3!important;grid-row:1!important/);
  assert.match(repair, /@media\(max-width:767px\)[\s\S]*?\.lux-topbar>\.lux-search\{grid-column:1\/-1!important;grid-row:2!important/);
});

test('checkout review follows delivery details and stacks below them on smaller screens', () => {
  const repair = html.split('id="shopmore-hero-logo-header-checkout-repair"')[1] || '';
  assert.match(repair, /grid-template-areas:"main summary"!important/);
  assert.match(repair, /grid-template-areas:"main" "summary"!important/);
  assert.match(repair, /#app \.checkout-main\{grid-area:main!important/);
  assert.match(repair, /#app \.checkout-summary\{grid-area:summary!important/);
});


test('gadget advertising hero renders real product and fallback image elements', () => {
  const heroStart = html.indexOf('function gadgetAdvertisingHeroMarkup(source)');
  const heroEnd = html.indexOf('\nfunction home()', heroStart);
  assert.ok(heroStart >= 0 && heroEnd > heroStart, 'gadget advertising hero renderer exists');
  const hero = html.slice(heroStart, heroEnd);
  assert.match(hero, /var originalImage=p\.image\|\|p\.image_url/);
  assert.match(hero, /image:image/);
  assert.match(hero, /image:image,originalImage:originalImage/);
  assert.match(hero, /data-fallback-src=/);
  assert.match(hero, /this\.src=this\.dataset\.fallbackSrc/);
  assert.match(hero, /item\.image=gadgetSpotlightImageUrl\(item\.image\)/);
  assert.match(hero, /image:'https:\/\/images\.unsplash\.com/);
  assert.match(hero, /class="shopmore-gadget-ad-art"><img src=/);
  assert.match(hero, /decoding="async"/);
  assert.match(hero, /loading="lazy"/);
});

test('footer brand lockup and copyright retain the ShopMore identity', () => {
  assert.match(html, /class="shopmore-footer-brand-lockup"/);
  assert.ok(html.includes('src="/assets/shopmore-owner-logo.png?v=20261207-owner-logo"'));
  assert.match(html, /<strong>ShopMore<\/strong>/);
  assert.match(html, /class="[^"]*\bfooter-copyright-brand\b[^"]*"/);
  assert.ok(html.includes("© '+new Date().getFullYear()+' ShopMore<br>All rights reserved."), 'footer copyright year is generated from the current year');
});


test('homepage footer follows the final trust strip with balanced spacing', () => {
  const fix = styleBody('shopmore-homepage-footer-spacing-fix');
  assert.ok(fix, 'homepage footer spacing override should exist');
  assert.match(fix, /#app #view > \.lux-trust\{padding-bottom:12px!important\}/);
  assert.match(fix, /#app:has\(> #view > \.hero-banner\) > \.lux-footer\{padding-top:12px!important\}/);
  assert.doesNotMatch(fix, /lux-mobile-nav|safe-area-inset-bottom/);
});

test('mobile homepage footer follows content without an automatic empty-height spacer', () => {
  const fix = styleBody('shopmore-natural-footer-spacing-v1');
  assert.ok(fix, 'natural footer spacing override should exist');
  assert.match(fix, /#app:has\(> #view > \.hero-banner\)\{flex:0 1 auto!important;min-height:0!important\}/);
  assert.match(fix, /#app:has\(> #view > \.hero-banner\) > \.lux-footer\{margin-top:0!important;padding-bottom:12px!important\}/);
  assert.doesNotMatch(fix, /margin-top:auto/);
  const bottomPanel = styleBody('shopmore-mobile-footer-bottom-panel-visibility');
  assert.ok(bottomPanel, 'mobile footer bottom panel visibility override should exist');
  assert.match(bottomPanel, /padding-bottom:calc\(18px \+ var\(--nav-h,54px\) \+ env\(safe-area-inset-bottom,0px\)\)!important/);
  assert.match(bottomPanel, /\.footer-bottom[^\{]*\{[\s\S]*?min-height:44px!important/);
  assert.match(html, /\.lux-mobile-nav\{position:fixed;z-index:100;left:0;right:0;bottom:0/);
  assert.match(html, /\.footer-bottom\{[^}]*padding:12px /);
});

test('shared page, footer and empty-state spacing stays compact', () => {
  const fix = styleBody('shopmore-natural-footer-spacing-v1');
  assert.match(fix, /#app #view>\.page\{padding-bottom:18px!important\}/);
  assert.match(fix, /#app #view>\.account-page,#app #view>\.page\.account-page\{padding-bottom:14px!important\}/);
  assert.match(premiumCss, /\.empty\{padding:26px 16px!important\}/);
  assert.match(premiumCss, /#app \.lux-footer \.footer-grid\{padding-top:18px!important;padding-bottom:20px!important;gap:20px!important\}/);
});


test('fixed bottom navigation has consistent cross-device sizing and page clearance', () => {
  const fix = styleBody('shopmore-cross-device-bottom-navigation-clearance');
  assert.ok(fix, 'cross-device bottom navigation clearance stylesheet should exist');
  assert.match(fix, /:root\{--nav-h:64px\}/);
  assert.match(fix, /#app\{[\s\S]*?padding-bottom:calc\(76px \+ env\(safe-area-inset-bottom,0px\)\)!important/);
  assert.match(fix, /\.lux-mobile-nav\{[\s\S]*?height:calc\(64px \+ env\(safe-area-inset-bottom,0px\)\)!important/);
  assert.match(fix, /grid-template-rows:minmax\(0,1fr\)!important/);
  assert.match(fix, /\.lux-mobile-nav small\{[\s\S]*?white-space:nowrap!important/);
  assert.match(fix, /@media\(min-width:760px\)[\s\S]*?width:min\(100%,760px\)!important/);
  assert.match(fix, /body\.shopmore-checkout-route \.lux-mobile-nav\s*\{\s*display:none!important;\s*\}/);
  assert.match(fix, /#app>\.lux-footer[\s\S]*?padding-bottom:12px!important/);
});

test('four bottom navigation actions stay visible in four explicit columns', () => {
  const fix = styleBody('shopmore-four-item-bottom-navigation-v1');
  assert.ok(fix, 'four-item bottom navigation stylesheet should exist');
  assert.ok(fix.includes('grid-template-columns:repeat(4,minmax(0,1fr))!important'));
  assert.ok(fix.includes('.lux-mobile-nav>a[href="#/account"]'));
  assert.ok(fix.includes('.lux-mobile-nav>a[href="#/account"]{grid-column:4!important}'));
  assert.ok(fix.includes('.lux-mobile-nav>button[data-bottom-wishlist]{grid-column:3!important}'));
  assert.ok(fix.includes('.lux-mobile-nav>a[href="#/"]{grid-column:1!important}'));
  assert.ok(fix.includes('.lux-mobile-nav>a[href="#/categories"]{grid-column:2!important}'));
  assert.ok(fix.includes('display:flex!important'));
  assert.ok(fix.includes('.lux-mobile-nav-copyright{display:none!important}'));
});

test('account bottom navigation is forced into the fourth slot by DOM order', () => {
  const fix = styleBody('shopmore-account-bottom-nav-dom-position-v1');
  assert.ok(fix, 'DOM-position bottom navigation stylesheet should exist');
  assert.ok(fix.includes('grid-template-columns:repeat(4,minmax(0,1fr))!important'));
  assert.ok(fix.includes('.lux-mobile-nav>a:nth-of-type(3)'));
  assert.ok(fix.includes('grid-column:4!important'));
  assert.ok(fix.includes('display:flex!important'));
  assert.ok(fix.includes('visibility:visible!important'));
  assert.ok(fix.includes('.lux-mobile-nav>button[data-bottom-wishlist]'));
  assert.ok(fix.includes('grid-column:3!important'));
});

test('bottom navigation uses full viewport width without side gutters', () => {
  const fix = styleBody('shopmore-bottom-nav-zero-side-gutters-v1');
  assert.ok(fix, 'zero-side-gutter navigation override should exist');
  assert.ok(fix.includes('padding-left:0!important'));
  assert.ok(fix.includes('padding-right:0!important'));
  assert.ok(fix.includes('gap:0!important'));
  assert.ok(fix.includes('grid-template-columns:repeat(4,minmax(0,1fr))!important'));
  assert.ok(fix.includes('.lux-mobile-nav>a:nth-of-type(3){grid-column:4!important'));
  assert.ok(fix.includes('justify-self:stretch!important'));
});


test('final bottom navigation override defeats later side padding and desktop width caps', () => {
  const fix = styleBody('shopmore-bottom-nav-final-edge-to-edge-v2');
  assert.ok(fix, 'final edge-to-edge navigation override should exist');
  assert.ok(fix.includes('left:0!important'));
  assert.ok(fix.includes('right:0!important'));
  assert.ok(fix.includes('width:auto!important'));
  assert.ok(fix.includes('padding:6px 0 env(safe-area-inset-bottom,0px)!important'));
  assert.ok(fix.includes('transform:none!important'));
  assert.ok(fix.includes('grid-template-columns:repeat(4,minmax(0,1fr))!important'));
  assert.ok(fix.includes('gap:0!important'));
  assert.ok(fix.includes('.lux-mobile-nav>a:nth-of-type(3){grid-column:4!important'));
  assert.ok(!fix.includes('width:min(100%,760px)'));
  assert.ok(
    html.lastIndexOf('id="shopmore-bottom-nav-final-edge-to-edge-v2"') >
    html.lastIndexOf('id="shopmore-account-bottom-nav-dom-position-v1"'),
    'final override must come after the older responsive navigation styles'
  );
});


test('bottom navigation is moved outside the app shell and fixed to the body viewport', () => {
  assert.ok(html.includes('function ensureBottomNavViewportHost()'));
  assert.ok(html.includes('document.body.appendChild(nav)'));
  assert.ok(html.includes('if(!home||!category||!saved||!account)'));
  assert.ok(html.includes('nav.innerHTML='));
  assert.ok(html.includes('grid-template-columns","repeat(4,minmax(0,1fr))","important"'));
  assert.ok(html.includes('function bind(){ensureBottomNavViewportHost();'));
  const hostFix = styleBody('shopmore-bottom-nav-body-viewport-host-v1');
  assert.ok(hostFix, 'body-level viewport host styles should exist');
  assert.ok(hostFix.includes('position:fixed!important'));
  assert.ok(hostFix.includes('left:0!important'));
  assert.ok(hostFix.includes('right:0!important'));
  assert.ok(hostFix.includes('bottom:0!important'));
  assert.ok(hostFix.includes('grid-template-columns:repeat(4,minmax(0,1fr))!important'));
  assert.ok(hostFix.includes('body>.lux-mobile-nav>a[href="#/account"]{grid-column:4!important'));
});


test('runtime reconciles Home, Categories, Saved and Account in a stable four-column viewport bar', () => {
  const start = html.indexOf('function ensureBottomNavViewportHost()');
  const end = html.indexOf('function bindFooterNavVisibility()', start);
  assert.ok(start >= 0 && end > start, 'bottom navigation repair helper should exist');
  const repair = html.slice(start, end);
  assert.ok(repair.includes("var home=nav.querySelector('a[href=\"#/\"]');"));
  assert.ok(repair.includes("var category=nav.querySelector('a[href=\"#/categories\"]');"));
  assert.ok(repair.includes("var saved=nav.querySelector('button[data-bottom-wishlist]');"));
  assert.ok(repair.includes("var account=nav.querySelector('a[href=\"#/account\"]');"));
  assert.ok(repair.includes('if(!home||!category||!saved||!account){'));
  assert.ok(repair.includes('grid-template-columns","repeat(4,minmax(0,1fr))","important"'));
  assert.ok(repair.includes('width","100vw","important"'));
  assert.ok(repair.includes('nav.appendChild(item)'));
  assert.doesNotMatch(repair, /querySelectorAll|getBoundingClientRect/);
  assert.ok(html.includes('window.addEventListener("pageshow",ensureBottomNavViewportHost)'));
  assert.ok(html.includes('html,body{width:100%!important;max-width:100%!important;min-width:0!important}'));
  assert.ok(html.includes('#app,#app>#view{width:100vw!important;max-width:100vw!important;min-width:0!important;align-self:stretch!important}'));
});


test('ATM and bank-transfer choices are presented by Flutterwave hosted checkout when available', () => {
  assert.match(html, /value="flutterwave" checked/);
  assert.match(html, /ShopMore Secure Checkout/);
  assert.match(html, /Secure payment with Flutterwave/);
  assert.match(html, /Your payments are securely processed by Flutterwave/);
  assert.match(html, /ATM\/debit card or bank transfer/);
  assert.match(html, /Flutterwave’s secure hosted page/);
  assert.doesNotMatch(html, /cardNetworks:\['VISA'|paymentProvider:provider/);
});

test('homepage hero photo covers its clipped edges without exposing a white hairline', () => {
  const fix = styleBody('shopmore-hero-edge-seam-fix-v1');
  assert.ok(fix, 'hero edge seam override should exist');
  assert.match(fix, /hero-slider\s*\{[^}]*overflow:hidden!important/s);
  assert.match(fix, /hero-slider\s*\{[^}]*border:0!important/s);
  assert.match(fix, /hero-slider\s*\{[^}]*background:#18251f!important/s);
  assert.match(fix, /hero-slider \.hero-slide \.hero-photo\s*\{[^}]*inset:-2px!important/s);
  assert.match(fix, /hero-slider \.hero-slide \.hero-photo\s*\{[^}]*width:auto!important/s);
  assert.match(fix, /hero-slider \.hero-slide \.hero-photo\s*\{[^}]*height:auto!important/s);
});


test('homepage head does not render a literal escaped newline marker above the page body',()=>{
 const escapedNewline='</style>'+String.fromCharCode(92)+'n</head>';
 const realNewline='</style>'+String.fromCharCode(10)+'</head>';
 assert.equal(html.includes(escapedNewline),false);
 assert.ok(new RegExp('</style>'+String.fromCharCode(10)+'<link rel="stylesheet" href="/assets/size-advisor\\.css\\?v=[^\\"]+">'+String.fromCharCode(10)+'</head>').test(html));
});


test('product search row fills the available width through the camera control', () => {
  const css = fs.readFileSync(path.resolve(__dirname, '..', 'assets', 'visual-product-scan.css'), 'utf8');
  assert.match(css, /#app \.lux-topbar>\.lux-search\{[\s\S]*?width:100%!important;[\s\S]*?min-width:0!important/);
  assert.match(css, /#app \.lux-topbar>\.lux-search input\{[\s\S]*?flex:1 1 0%!important;[\s\S]*?width:0!important/);
  assert.match(css, /#app \.lux-topbar>\.lux-search #search-button,[\s\S]*?#shopmore-visual-scan\{[\s\S]*?flex:0 0 34px!important/);
});


test('bottom navigation has a route-aware frosted-glass active state', () => {
  const start = html.indexOf('function ensureBottomNavViewportHost()');
  const end = html.indexOf('function bindFooterNavVisibility()', start);
  const repair = html.slice(start, end);
  assert.match(repair, /var activeHash=\(location\.hash\|\|"#\/"\)\.split\("\?"\)\[0\]/);
  assert.match(repair, /var savedRoute=activeHash\.indexOf\("\#\/account\/saved-items"\)===0/);
  assert.match(repair, /item===saved\?savedRoute/);
  assert.match(repair, /activeHash\.indexOf\("\#\/account"\)===0&&!savedRoute/);
  assert.match(repair, /classList\.toggle\("shopmore-nav-active",active\)/);
  assert.match(repair, /setAttribute\("aria-current","page"\)/);
  assert.match(repair, /nav\.style\.setProperty\("--shopmore-active-index",String\(activeIndex\)\)/);
  const glass = styleBody('shopmore-glass-bottom-navigation-v3');
  assert.ok(glass, 'flowing glass navigation styles should exist');
  assert.match(glass, /backdrop-filter:saturate\(165%\) blur\(20px\)/);
  assert.match(glass, /transform:translate3d\(calc\(var\(--shopmore-active-index,0\)\*100%\),0,0\)/);
  assert.match(glass, /cubic-bezier\(\.22,1,\.36,1\)/);
  assert.match(glass, /prefers-reduced-motion:reduce/);
});


test('bottom navigation glass uses ShopMore gold and teal instead of black styling',()=>{
 const glass=styleBody('shopmore-glass-bottom-navigation-v3');
 assert.ok(glass,'updated ShopMore brand glass style should exist');
 assert.match(glass,/background:rgba\(255,253,247,\.88\)!important/);
 assert.match(glass,/color:#0f766e!important/);
 assert.match(glass,/rgba\(212,175,106,\.48\)/);
 assert.doesNotMatch(glass,/background:rgba\(17,24,39|#101010|#000/);
 assert.match(glass,/shopmore-glass-flow/);
 assert.match(glass,/\.lux-mobile-nav:before/);
 assert.match(glass,/\.lux-mobile-nav:after/);
});

test('product gallery is stable, responsive, and includes selectable thumbnails',()=>{
 const gallery=styleBody('shopmore-full-size-product-image-gallery');
 assert.ok(gallery,'responsive product gallery styles should exist');
 assert.match(html,/#modal-root:has\(\.product-gallery-viewer\).*background:#fff/s);
 assert.match(html,/height:100dvh/);
 assert.match(html,/object-fit:contain!important/);
 assert.match(html,/product-gallery-thumbnails/);
 assert.match(html,/env\(safe-area-inset-bottom/);
 assert.match(html,/class="product-gallery-thumbnails"/);
 assert.match(html,/data-gallery-to=/);
 assert.match(html,/e\.target&&e\.target\.id==="product-gallery-image"/);
 assert.match(html,/Math\.abs\(delta\)>65/);
});


test('gadget spotlight uses the product-card panel surface and the duplicate lower hero panel is removed',()=>{
 const panel=styleBody('shopmore-gadget-product-panel-unified-v1');
 assert.ok(panel,'unified product-card style should exist');
 assert.match(panel,/background:#fff!important/);
 assert.match(panel,/border:1px solid #e5e7eb!important/);
 assert.match(panel,/border-radius:18px!important/);
 const homeStart=html.indexOf('function home()');
 const homeEnd=html.indexOf('function productSortPrice',homeStart);
 assert.ok(homeStart>=0&&homeEnd>homeStart,'homepage renderer should exist');
 const home=html.slice(homeStart,homeEnd);
 assert.ok(home.includes('gadgetAdvertisingHeroMarkup(products)'),'homepage should render the gadget spotlight');
 assert.ok(!home.includes('legacyHeroMarkup()'),'remove the separate duplicate promotional panel after the homepage product sections');
});
