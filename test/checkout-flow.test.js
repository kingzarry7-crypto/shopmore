const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
const html = () => read('index.html');
const styles = () => read('assets/premium.css');
const checkout = () => {
  const source = html();
  const start = source.indexOf('async function checkout()');
  const end = source.indexOf('\nfunction account()', start);
  assert.ok(start >= 0 && end > start, 'checkout renderer should exist');
  return source.slice(start, end);
};

test('checkout uses fetched store settings and fails closed when they are unavailable', () => {
  const source = checkout();
  assert.match(source, /\/api\/store-settings/);
  assert.match(source, /shipping_fee/);
  assert.match(source, /free_shipping_from/);
  assert.match(source, /settings unavailable|could not load store settings|try again/i);
});

test('checkout offers Flutterwave only and does not render manual OPay or PalmPay transfer choices', () => {
  const source = checkout();
  assert.doesNotMatch(source, /opay_account_name|opay_account_number|palmpay_account_name|palmpay_account_number|value:'opay'|value:'palmpay'/);
  assert.doesNotMatch(source, /cash on delivery|pay when your order is delivered/i);
  assert.match(source, /value="flutterwave" checked/);
  assert.match(source, /ShopMore Secure Checkout/);
  assert.match(source, /Your payments are securely processed by Flutterwave/);
  assert.match(source, /Your payment is processed on Flutterwave’s secure hosted page/);
});

test('checkout matches the backend customer contract and uses the real cart subtotal function', () => {
  const source = checkout();
  assert.match(source, /name="email"[^>]*type="email"[^>]*required/);
  assert.match(source, /sub\(\)/);
  assert.doesNotMatch(source, /subtotal\(\)/);
  assert.match(source, /name="firstName"/);
  assert.match(source, /name="lastName"/);
});

test('checkout progress buttons scroll to the matching sections without changing the storefront route', () => {
  const source = html();
  const view = checkout();
  for (const target of ['checkout-address-card', 'checkout-delivery-card', 'checkout-payment-card']) {
    assert.match(view, new RegExp('data-checkout-scroll="' + target + '"'));
    assert.match(view, new RegExp('id="' + target + '"'));
  }
  assert.match(source, /document\.querySelectorAll\("\[data-checkout-scroll\]"\)/);
  assert.match(source, /target\.scrollIntoView\(\{behavior:"smooth",block:"start"\}\)/);
  assert.doesNotMatch(view, /href="#checkout-(address|delivery|payment)-card"/);
});

test('Flutterwave payment card displays brand identity and coloured card-network marks', () => {
  const view = checkout();
  assert.match(view, /class="checkout-payment checkout-payment-flutterwave active"/);
  assert.match(view, /class="checkout-payment-mark flutterwave-brand"/);
  assert.match(view, /flutterwave-wordmark/);
  assert.match(view, /\/assets\/flutterwave-icon\.svg/);
  assert.match(view, /checkout-brand-visa/);
  assert.match(view, /checkout-brand-mastercard/);
  assert.match(view, /checkout-brand-verve/);
  assert.match(view, /checkout-brand-bank/);
  assert.match(view, /value="flutterwave" checked/);
});

test('checkout order review shows real item options and configured delivery amount', () => {
  const source = checkout();
  assert.match(source, /item\.size/);
  assert.match(source, /item\.color/);
  assert.match(source, /item\.qty/);
  assert.match(source, /Number\(item\.price\|\|0\)\*Number\(item\.qty\|\|1\)/);
  assert.match(source, /Delivery|Shipping/i);
  assert.match(source, /couponCode/);
});

test('checkout does not claim unsupported rider notes, courier selection, or delivery time promises', () => {
  const source = checkout();
  assert.doesNotMatch(source, /name="note"|name="courier"|arrives tomorrow|same.day delivery|guaranteed delivery date/i);
});

test('checkout styles use the approved Shop More palette and stack on mobile', () => {
  const css = styles();
  for (const color of ['#0F6E56', '#E1F5EE', '#FAECE7', '#FAEEDA']) {
    assert.ok(css.toLowerCase().includes(color.toLowerCase()), 'missing approved color ' + color);
  }
  assert.match(css, /@media\s*\(max-width:\s*640px\)/);
  assert.match(css, /checkout-layout|checkout-grid/);
  assert.match(css, /html:has\(\.checkout-page\),body:has\(\.checkout-page\)\{scroll-behavior:auto!important;overflow-anchor:none!important\}/);
  assert.match(css, /html\.shopmore-checkout-route,body\.shopmore-checkout-route\{overflow-anchor:none!important\}/);
});

test('checkout contains no manual transfer form, transfer reference submission or OPay/PalmPay UI', () => {
  const source = html();
  assert.doesNotMatch(source, /showManualTransfer|startOpay|showOpay|data-manual-transfer|paymentReference|transfer-reference-form|I have transferred|OPay transfer|PalmPay transfer/);
  assert.match(source, /api\(\"\/api\/flutterwave\/create\",\{orderId:j\.order\.id\}\)/);
});


test('product detail shows delivery information based on each product shipping origin', () => {
  const source = html();
  const start = source.indexOf('function detail()');
  const end = source.indexOf('\nfunction cartPage()', start);
  assert.ok(start >= 0 && end > start, 'product detail renderer should exist');
  const detail = source.slice(start, end);
  assert.match(detail, /p\.shipping_origin/);
  assert.match(detail, /Within 72 hours/);
  assert.match(detail, /Approximately /);
  assert.match(detail, /product_delivery_fee/);
  assert.doesNotMatch(detail, /Card · Bank transfer/);
});


test('product cards hide rating and review counts when the product has no verified rating data', () => {
  const source = html();
  const start = source.indexOf('function card(p)');
  const end = source.indexOf('\nfunction initHeroSlider()', start);
  assert.ok(start >= 0 && end > start, 'product card renderer should exist');
  const card = source.slice(start, end);
  assert.match(card, /ratingCount|showRating|hasRating/);
  assert.match(card, /p\.rating/);
  assert.match(card, /p\.reviews/);
});


test('fallback storefront announcement does not promise an unconfigured payment method', () => {
  const settings = read('api/_store-settings.js');
  assert.match(settings, /announcement:/);
  assert.doesNotMatch(settings, /Pay with OPay|Pay with PalmPay|Card payment/i);
  const source = html();
  const start = source.indexOf('function shell(view)');
  const end = source.indexOf('\nfunction render(scroll)', start);
  assert.ok(start >= 0 && end > start, 'storefront shell should exist');
  assert.doesNotMatch(source.slice(start, end), /Free delivery on orders over|Pay with OPay/i);
});


test('checkout allows an empty optional coupon and submits orders with an async handler', () => {
  const source = html();
  const start = source.indexOf('async function checkout()');
  const end = source.indexOf('\nfunction account()', start);
  const view = source.slice(start, end);
  assert.match(view, /name="couponCode"[^>]*maxlength="32"/);
  assert.doesNotMatch(view, /name="couponCode"[^>]*required/);
  assert.match(view, /Optional — leave this blank to continue without a coupon/);
  assert.match(source, /async function placeOrder\(form\)/);
  assert.doesNotMatch(source, /(?<!async )function placeOrder\(form\)[\s\S]{0,500}await api\("\/api\/orders"/);
});


test('order creation and optional promotions execute inside one database transaction', () => {
  const api = read('api/orders.js');
  const migration = read('supabase/migrations/20261202210000_atomic_order_creation.sql');
  assert.match(api, /rpc\/create_shopmore_order/);
  assert.match(api, /p_user_id: session\.user\.id/);
  assert.match(api, /p_coupon_code: couponCode \|\| null/);
  assert.doesNotMatch(api, /rest\/v1\/order_items|rpc\/reserve_order_stock|rest\/v1\/orders[\s\S]{0,80}method: 'POST'/);
  assert.match(migration, /apply_automatic_promotion/);
  assert.match(migration, /exception when others/);
  assert.match(migration, /reserve_order_stock/);
});

test('mobile checkout ends at the footer without a reserved bottom-nav gap', () => {
  const source = html();
  const css = styles();
  assert.match(source, /classList\.toggle\("shopmore-checkout-route",route\.route==="checkout"\)/);
  assert.match(source, /body\.shopmore-checkout-route #app\{padding-bottom:0!important\}/);
  assert.match(source, /body\.shopmore-checkout-route \.lux-mobile-nav\{display:none!important\}/);
});

test('placing an incomplete checkout order does not trigger browser auto-scroll', () => {
  const source = html();
  const start = source.indexOf('async function placeOrder(form)');
  const end = source.indexOf('\ndocument.addEventListener("click",function(e){', start);
  assert.ok(start >= 0 && end > start, 'placeOrder handler should exist');
  const handler = source.slice(start, end);
  assert.doesNotMatch(handler, /checkValidity\(\)|reportValidity\(\)|\.focus\(|scrollIntoView|scrollTo\(\)/);
  assert.match(handler, /requiredFields=\[\["firstName"/);
  assert.match(handler, /Please enter your first name/);
  assert.match(handler, /Please enter a valid email address/);
  assert.match(handler, /couponCode/);
  assert.match(checkout(), /id="checkout-form" class="checkout-layout" novalidate/);
  assert.match(checkout(), /class="btn primary checkout-submit" type="submit"/);
  assert.match(source, /if\(cf\)\{cf\.noValidate=true;var placeOrderButton=cf\.querySelector\("\.checkout-submit"\);if\(placeOrderButton\)placeOrderButton\.type="submit";cf\.addEventListener\("submit"/);
  assert.doesNotMatch(source, /cf\.addEventListener\("keydown"/);
  assert.match(source, /cf\.addEventListener\("submit",function\(e\)\{var checkoutSubmitScrollY=window\.scrollY\|\|window\.pageYOffset\|\|0;e\.preventDefault\(\);e\.stopImmediatePropagation\(\);placeOrder\(cf\);requestAnimationFrame/);
  assert.match(source, /var checkoutSubmitScrollY=window\.scrollY\|\|window\.pageYOffset\|\|0/);
  assert.match(source, /requestAnimationFrame\(function\(\)\{requestAnimationFrame\(function\(\)\{if\(document\.getElementById\("checkout-form"\)===cf\)/);
  assert.match(source, /window\.scrollTo\(\{top:checkoutSubmitScrollY,left:0,behavior:"auto"\}\)/);
  assert.match(checkout(), /class="btn primary checkout-submit" type="submit"/);
});

test('checkout navigation avoids native hash scrolling and keeps the current viewport stable', () => {
  const source = html();
  assert.match(source, /function navigateToCheckout\(\).*history\.pushState/);
  assert.match(source, new RegExp(String.raw`a\.cart-checkout\[href="#/checkout"\]`));
  assert.match(source, /save\(\);navigateToCheckout\(\)/);
  assert.doesNotMatch(source, /checkoutY|window\.scrollTo\(0,checkoutY/);
  assert.doesNotMatch(source, /placeOrderButton\.addEventListener\("click"/);
  assert.match(source, /cf\.addEventListener\("submit",function\(e\)\{var checkoutSubmitScrollY=window\.scrollY\|\|window\.pageYOffset\|\|0;e\.preventDefault\(\);e\.stopImmediatePropagation\(\);placeOrder\(cf\);requestAnimationFrame/);
});

test('checkout payment choices and summary remain white with readable text', () => {
  const source = html();
  assert.match(source, /shopmore-checkout-white-and-no-jump-v1/);
  assert.match(source, /#app \.checkout-payment\.active\{border:2px solid #15803d!important;background:#f0fdf4!important\}/);
  assert.match(source, /body\.shopmore-checkout-route #app \.checkout-summary,[\s\S]*?position:static!important/);
});


test('checkout final surface override keeps every checkout panel white on the dark storefront theme', () => {
  const source = html();
  assert.match(source, /shopmore-checkout-final-white-mobile-stability-v2/);
  assert.match(source, /#app \.checkout-page \.checkout-card,[\s\S]*?background:#fff!important/);
  assert.match(source, /color-scheme:light!important/);
  assert.match(source, /#app \.checkout-page \.checkout-submit[\s\S]*?touch-action:manipulation!important/);
  assert.match(source, /@media\(max-width:767px\)[\s\S]*?\.checkout-layout\{display:grid!important;grid-template-columns:minmax\(0,1fr\)/);
});


test('checkout exposes inline accessible errors for required customer and payment fields', () => {
  const source = html();
  const view = checkout();
  for (const field of ['firstName', 'lastName', 'phone', 'email', 'state', 'city', 'address', 'payment', 'couponCode']) {
    assert.ok(view.includes('data-checkout-error-for="' + field + '"'), 'missing inline error target for ' + field);
  }
  assert.match(source, /function setCheckoutFieldError\(form,name,message\)/);
  const start = source.indexOf('async function placeOrder(form)');
  const end = source.indexOf('\ndocument.addEventListener("click",function(e){', start);
  const handler = source.slice(start, end);
  assert.match(handler, /setCheckoutFieldError\(form,fieldName/);
  assert.match(handler, /setCheckoutFieldError\(form,"email"/);
  assert.match(handler, /setCheckoutFieldError\(form,"couponCode"/);
  assert.doesNotMatch(handler, /\.focus\(|scrollIntoView|scrollTo\(/);
});


test('checkout prevents repeated taps and retries failed Flutterwave initialization on the same order', () => {
  const source = html();
  const start = source.indexOf('async function placeOrder(form)');
  const end = source.indexOf('\ndocument.addEventListener("click",function(e){', start);
  const handler = source.slice(start, end);
  assert.match(handler, /form\.dataset\.orderSubmitting==="true"/);
  assert.match(handler, /submitButton&&submitButton\.disabled/);
  assert.match(handler, /form\.dataset\.pendingCardOrderId/);
  assert.match(handler, /Retry Flutterwave payment/);
  assert.match(handler, /api\("\/api\/flutterwave\/create",\{orderId:j\.order\.id\}\)/);
  assert.match(handler, /paymentMethod:"flutterwave",paymentProvider:"flutterwave"/);
  assert.doesNotMatch(handler, /cart=\[\]/);
});

test('failed order creation preserves the cart and shows a retryable checkout error', () => {
  const source = html();
  const start = source.indexOf('async function placeOrder(form)');
  const end = source.indexOf('\ndocument.addEventListener("click",function(e){', start);
  const handler = source.slice(start, end);
  assert.match(handler, /catch\(e\)\{form\.dataset\.orderSubmitting="false"/);
  assert.match(handler, /toast\(e\.message\|\|"Checkout failed"\)/);
  assert.doesNotMatch(handler, /cart=\[\]/);
  assert.match(handler, /btn\.disabled=false/);
});

test('ShopMore AI avatar stays clear of the mobile account navigation', () => {
  const source = html();
  const chat = read('support-chat.js');
  const css = read('support-chat.css');
  assert.match(chat, /shopmore-assistant-avatar\.svg\?v=20270102-orb-motion1/);
  assert.ok(read('shopmore-assistant-avatar.svg').includes('<svg'), 'the animated ShopMore orb SVG must exist in the deployed root assets');
  assert.match(chat, /if\(img\.complete\)\{if\(img\.naturalWidth>0\)loaded\(\);else missing\(\)\}/);
  assert.match(source, /function restoreShopMoreViewport\(previousY\)/);
  assert.match(source, /requestAnimationFrame\(function\(\)\{requestAnimationFrame\(function\(\)/);
  assert.match(source, /document\.documentElement\.style\.scrollBehavior="auto"/);
  assert.match(chat, /sm-chat-launch-avatar/);
  assert.match(css, /#shopmore-support-root\{[^}]*bottom:calc\(var\(--nav-h,54px\) \+ env\(safe-area-inset-bottom,0px\) \+ 12px\);z-index:9998/);
  assert.match(css, /@media\(max-width:767px\)[\s\S]*?#shopmore-support-root\{[^}]*z-index:1000000!important/);
  assert.match(css, /#shopmore-support-launch\{width:48px!important;height:48px!important\}/);
});

test('checkout presents a real standard delivery choice and never invents pickup or courier options', () => {
  const source = checkout();
  assert.match(source, /checkout-delivery-option/);
  assert.match(source, /Standard delivery/);
  assert.match(source, /shipping===0\?'FREE':money\(shipping\)/);
  assert.doesNotMatch(source, /Pickup:|pickup address/i);
  assert.match(source, /ShopMore Delivery Guarantee/);
});

test('checkout shows a clear item, delivery and discount calculation note', () => {
  const source = checkout();
  assert.match(source, /Product subtotal/);
  assert.match(source, /Discounts/);
  assert.match(source, /verified when your order is created/);
  assert.match(source, /Order total/);
  assert.match(source, /checkout-payment-trust/);
  assert.match(source, /Your order status updates after Flutterwave independently confirms the payment/);
});

test('mobile checkout has a fixed safe-area-aware submit bar connected to the existing form', () => {
  const source = checkout();
  const styles = read('assets/premium.css');
  assert.match(source, /class="checkout-sticky-bar"/);
  assert.match(source, /form="checkout-form"/);
  assert.match(styles, /\.checkout-sticky-bar\{position:fixed/);
  assert.match(styles, /env\(safe-area-inset-bottom/);
});

test('checkout explains ShopMore delivery guarantee and the ₦2,100 coupon policy without claiming automatic cash credit', () => {
  const source = checkout();
  assert.match(source, /ShopMore Delivery Guarantee/);
  assert.match(source, /₦2,100 ShopMore coupon/);
  assert.match(source, /15 consecutive days/);
  assert.match(source, /60 days after dispatch/);
  assert.match(source, /\/shipping#delivery-guarantee/);
  assert.doesNotMatch(source, /automatic cash payment|automatic wallet credit/i);
});

test("checkout amounts use high-contrast text and checkout route shows the skeleton shimmer while data loads", () => {
  const source = html();
  const css = styles();
  assert.match(source, /checkout:"Loading checkout…"/);
  assert.match(source, /route.route==="checkout"\?checkout\(\):track\(\)/);
  assert.match(css, /body\.shopmore-checkout-route #app \.checkout-grand-total strong\{color:#0f6e56!important;font-size:22px!important/);
  assert.match(css, /body\.shopmore-checkout-route #app \.checkout-item-price[^}]*color:#172b25!important/);
});

test("checkout reports saved-address fetch failures instead of silently hiding them", () => {
  const source = html();
  assert.match(source, /savedAddressLoadError=true/);
  assert.match(source, /Saved addresses could not be loaded\. You can still enter a new delivery address/);
});

test("order creation uses the shared skeleton loader and starts Flutterwave checkout", () => {
  const source = html();
  const start = source.indexOf('async function placeOrder(form)');
  const end = source.indexOf('\ndocument.addEventListener("click",function(e){', start);
  const handler = source.slice(start, end);
  assert.match(handler, /btn.innerHTML=shopmoreSkeletonLoaderMarkup\("Creating secure order…"/);
  assert.match(handler, /api\("\/api\/flutterwave\/create"/);
  assert.doesNotMatch(handler, /Submitting payment reference|Loading secure payment instructions|paymentReference|transfer reference/i);
});


function productNavigationClickHandler() {
  const source = html();
  const start = source.indexOf('document.addEventListener("click",function(e){\nvar productLink=');
  const end = source.indexOf('\ndocument.addEventListener("touchstart"', start);
  assert.ok(start >= 0 && end > start, 'delegated product navigation handler should exist');
  return source.slice(start, end);
}

test('product links navigate in-app only for safe same-origin product clicks', () => {
  const source = html();
  const handler = productNavigationClickHandler();

  assert.match(handler, /e\.button===0/);
  for (const modifier of ['metaKey', 'ctrlKey', 'shiftKey', 'altKey']) {
    assert.ok(handler.includes('!e.' + modifier), 'modified clicks must remain native: ' + modifier);
  }
  assert.match(handler, /!e\.defaultPrevented/);
  assert.match(handler, /hasAttribute\("download"\)/);
  assert.match(handler, /productTarget==="_self"/);
  assert.match(handler, /new URL\(productLink\.href,location\.href\)/);
  assert.match(handler, /productUrl\.origin===location\.origin/);
  assert.match(handler, /pathname\.match/);
  assert.match(handler, /decodeURIComponent\(productMatch\[1\]\)/);
  assert.match(handler, /e\.preventDefault\(\);navigateProductPath\(productSlug\);return/);
  assert.match(source, /var routeLink=e\.target\.closest\('a\[href\^="#"\]'\)/);
});

test('malformed and empty product slugs are not converted into invalid hash routes', () => {
  const handler = productNavigationClickHandler();
  assert.match(handler, /catch\(productSlugError\)\{productSlug=""\}/);
  assert.match(handler, /if\(productSlug\.trim\(\)\)/);
});

test('loaded product details render immediately without showing the navigation skeleton overlay', () => {
  const source = html();
  const start = source.indexOf('function render(scroll){');
  const end = source.indexOf('\nvar abandonedCartSyncKey=', start);
  assert.ok(start >= 0 && end > start, 'route renderer should exist');
  const renderer = source.slice(start, end);

  assert.match(renderer, /var productDataReady=\(route\.route==="product"\|\|route\.route==="shop"\|\|route\.route==="categories"\)&&productsLoaded/);
  assert.match(renderer, /route\.route==="product"\?\(productDataReady\?Promise\.resolve\(detail\(\)\):new Promise/);
  assert.match(renderer, /if\(isAsyncRoute&&\(!productDataReady\|\|showShopSkeleton\)&&!preserveServerProductFallback&&\(route\.route!=="product"\|\|routeChanged\|\|!currentView\|\|!currentView\.querySelector\("\[data-variant-picker\]"\)\)\)/);
  assert.match(renderer, /navigationRenderId!==renderId/);
});

test('product routes keep the skeleton while products are pending and retain retry recovery on failure', () => {
  const source = html();
  const start = source.indexOf('function render(scroll){');
  const end = source.indexOf('\nvar abandonedCartSyncKey=', start);
  const renderer = source.slice(start, end);
  const detailStart = source.indexOf('function detail(){');
  const detailEnd = source.indexOf('\nfunction cartPage()', detailStart);
  assert.ok(detailStart >= 0 && detailEnd > detailStart, 'product detail renderer should exist');
  const detailView = source.slice(detailStart, detailEnd);

  assert.match(renderer, /routeLoadingView\(route\.route\)/);
  assert.match(renderer, /productDataReady\?Promise\.resolve\(detail\(\)\):new Promise/);
  assert.match(source, /product:"Opening product…"/);
  assert.match(detailView, /shopmore-product-loading/);
  assert.match(detailView, /productsLoadError/);
  assert.match(detailView, /data-retry-products/);
  assert.match(source, /navigationRenderId!==renderId/);
});

test('product URLs support direct paths, hash routes, and browser history navigation', () => {
  const source = html();
  assert.match(source, /if\(clean\[0\]==="product"\)return\{route:"product",slug:/);
  assert.match(source, /if\(parts\[0\]==="product"\)return\{route:"product",slug:/);
  assert.match(source, /window\.addEventListener\("popstate",function\(\)\{galleryHistoryOpen=false;closeModal\(\);render\(false\)\}/);
  assert.match(source, /href="\/product\/'\+encodeURIComponent\(p\.slug\)\+'/);
});


test('checkout payment card uses a white high-contrast panel and places trust badges below card logos', () => {
  const source = checkout();
  const stylesSource = styles();
  const logos = source.indexOf('class="checkout-card-brands"');
  const trust = source.indexOf('class="checkout-trust-strip"');
  assert.ok(logos >= 0 && trust > logos, 'security and shopper trust badges must sit below card-network logos');
  assert.match(source, /Secure, encrypted payment/);
  assert.match(source, /Trusted by thousands of shoppers/);
  assert.match(source, /checkout-trusted-shoppers/);
  assert.doesNotMatch(source, /checkout-payment-disclaimer|ShopMore does not accept payments sent to personal/i);
  assert.match(stylesSource, /\.checkout-payment-flutterwave\.active\s*\{\s*background:#fff!important/);
  assert.match(stylesSource, /\.checkout-trust-strip/);
});

test('guest checkout opens the current ShopMore auth modal and keeps the cart for post-login checkout', () => {
  const source = html();
  const view = checkout();
  assert.match(view, /authMode="login";authMethod="email"/);
  assert.match(view, /requestAnimationFrame\(function\(\)\{if\(route&&route\.route==="checkout"&&!profile\)loginModal\(\)\}\)/);
  assert.match(view, /Your cart is saved/);
  assert.match(view, /data-login/);
  assert.doesNotMatch(view, /<h2>Login required<\/h2>/);
  assert.match(source, /function loginModal\(\).*renderAuthForm\(\)/);
  assert.match(source, /if\(lr\.data\.session\)await hydrate\(lr\.data\.session\.access_token\);closeModal\(\);toast\("Signed in"\);render\(false\)/);
  assert.match(source, /if\(vr\.data\.session\)\{await hydrate\(vr\.data\.session\.access_token\);pendingEmailSignup=null;closeModal\(\);toast\("Email verified"\);render\(false\)/);
});
