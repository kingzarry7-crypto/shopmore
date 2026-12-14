const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

test('Flash Sale renders a dedicated panel with a feature tile and selected active products', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  assert.match(html, /function flashDealCampaign\(product\)/);
  assert.match(html, /function flashDealShelfMarkup\(source,location\)/);
  assert.match(html, /shopmore-flash-panel/);
  assert.match(html, /shopmore-flash-featured/);
  assert.match(html, /Selected flash sale products/);
  assert.match(html, /flashDealCampaign\(product\)/);
  assert.match(html, /data-flash-end=/);
  assert.match(html, /flashDealShelfMarkup\(products,'home'\)/);
  assert.match(html, /flashDealShelfMarkup\(list,"search"\)/);
  assert.match(html, /shopmore-flash-product-tag/);
});

test('Flash Sale uses responsive product tiles and a dedicated mobile panel', () => {
  const css = fs.readFileSync(path.join(__dirname, '..', 'assets', 'flash-deals.css'), 'utf8');
  assert.match(css, /\.shopmore-flash-panel\{/);
  assert.match(css, /\.shopmore-flash-featured\{/);
  assert.match(css, /grid-template-columns:repeat\(3,minmax\(0,1fr\)\)/);
  assert.match(css, /@media\(max-width:760px\)/);
  assert.match(css, /grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/);
  assert.match(css, /prefers-reduced-motion:reduce/);
  assert.match(css, /shopmoreFlashIconPulse/);
  assert.match(css, /shopmoreFlashSparkle/);
  assert.match(css, /\.shopmore-flash-featured>strong i:before/);

  assert.doesNotMatch(css, /width:\s*100vw|position:\s*fixed/);
});

test('admin promotion guidance explains how to create a timed Flash Deal', () => {
  const admin = fs.readFileSync(path.join(__dirname, '..', 'admin.html'), 'utf8');
  assert.match(admin, /Create automatic promotion or Flash Deal/);
  assert.match(admin, /Selected product IDs/);
  assert.match(admin, /future end time/);
});

test('Flash Sale selects only active, unexpired, in-stock products and deduplicates IDs', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  const fn = html.slice(html.indexOf('function flashDealCampaign'), html.indexOf('var shopMoreFlashTimerStarted'));
  assert.match(fn, /p\.active!==false/);
  assert.match(fn, /end>now/);
  assert.match(fn, /seen\.has\(String\(product\.id\)\)/);
  assert.match(fn, /if\(!campaign\|\|seen\.has/);
  assert.match(fn, /inStock/);
});


test('Flash Sale accepts active promotions without an expiry date and rejects expired or not-yet-started deals', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  const start = html.indexOf('function flashDealCampaign(product)');
  const end = html.indexOf('function flashDealCardMarkup(product)', start);
  assert.ok(start >= 0 && end > start, 'Flash Sale campaign selector is present');
  const context = { Date: { now: () => Date.parse('2026-12-08T12:00:00.000Z'), parse: Date.parse } };
  vm.runInNewContext(html.slice(start, end) + ';this.selectCampaign=flashDealCampaign;', context);
  const select = context.selectCampaign;
  const noExpiry = { id: 'no-expiry', active: true, discount_type: 'percentage', discount_value: 15 };
  assert.equal(select({ promotions: [noExpiry] }).id, 'no-expiry');
  assert.equal(select({ promotions: [{ id: 'expired', active: true, ends_at: '2026-12-08T11:59:59.000Z' }] }), null);
  assert.equal(select({ promotions: [{ id: 'future', active: true, starts_at: '2026-12-08T12:00:01.000Z' }] }), null);
  assert.equal(select({ promotions: [{ id: 'paused', active: false }] }), null);
  assert.equal(select({ promotions: [{ id: 'invalid-end', active: true, ends_at: 'not-a-date' }] }), null);
});

test('Flash Sale countdown uses the earliest selected campaign end time', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  assert.match(html, /deals\.map\(function\(product\)\{return flashDealCampaign\(product\)\.ends_at;\}\)/);
  assert.match(html, /data-flash-end=/);
  assert.match(html, /function updateShopMoreFlashCountdowns\(\)/);
  assert.match(html, /setInterval\(updateShopMoreFlashCountdowns,1000\)/);
});



test('Flash Sale module loads before storefront routing can render the route', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  const flashScript = html.indexOf('/assets/flash-sale-page.js?v=20261214-image-fallback1');
  const appScript = html.lastIndexOf('<script', html.indexOf('function render(scroll)'));
  assert.ok(flashScript >= 0 && appScript > flashScript);
  assert.equal(html.includes('flash-sale-page.js?v=20261207-complete2" defer'), false);
});

test('Flash Sale add-to-cart uses the storefront option-aware cart handler', () => {
  const page = fs.readFileSync(path.join(__dirname, '..', 'assets', 'flash-sale-page.js'), 'utf8');
  assert.ok(page.includes('typeof window.add==="function"){window.add(id,1,b);return'));
  assert.ok(page.includes('Array.isArray(p.variants)&&p.variants.length'));
  assert.ok(page.includes('OFF AT CHECKOUT'));
});


test('dedicated Flash Sale renderer builds an active featured deal without throwing', () => {
  const page = fs.readFileSync(path.join(__dirname, '..', 'assets', 'flash-sale-page.js'), 'utf8');
  const context = {
    window: {},
    Date: { now: () => Date.parse('2026-12-08T12:00:00.000Z'), parse: Date.parse },
    products: [{
      id: 'flash-product-1',
      slug: 'test-flash-product',
      title: 'Test Flash Product',
      description: 'A test product description',
      category: 'Electronics',
      price: 8000,
      old_price: 8000,
      stock: 7,
      promotions: [{
        id: 'flash-promo-1',
        active: true,
        discount_type: 'percentage',
        discount_value: 20,
        starts_at: '2026-12-08T11:00:00.000Z',
        ends_at: '2026-12-09T12:00:00.000Z'
      }]
    }],
    flashDealCampaign: product => (product.promotions || []).find(p => p.active),
    esc: value => String(value == null ? '' : value).replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch])),
    productDescriptionForDisplay: description => description,
    sanitizeProductDescriptionHtml: description => description
  };
  vm.runInNewContext(page, context);
  const markup = context.window.shopMoreDedicatedFlashSale();
  assert.match(markup, /Test Flash Product/);
  assert.match(markup, /Deal of the Day/);
  assert.match(markup, /20%/);
  assert.match(markup, /sm-fsale-card/);

  context.products[0].promotions[0].discount_type = 'fixed';
  context.products[0].promotions[0].discount_value = 500;
  const fixedMarkup = context.window.shopMoreDedicatedFlashSale();
  assert.match(fixedMarkup, /SAVE/);
  assert.match(fixedMarkup, /AT CHECKOUT/);
  assert.match(fixedMarkup, /₦500/);
});

test('Flash Sale remains usable when the catalogue request fails', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  assert.ok(html.includes('route.route==="flash-sale"?(productsLoaded?Promise.resolve().then(function(){return window.shopMoreDedicatedFlashSale()}):loadProducts().then(function(){return window.shopMoreDedicatedFlashSale()})).catch(function(error){return shopMoreFlashSaleErrorView(error)})'));
  assert.ok(html.includes('function shopMoreFlashSaleErrorView(error)'));
});

test('Flash Sale renderer errors are isolated and show a dedicated retry state', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  assert.match(html, /Promise\.resolve\(\)\.then\(function\(\)\{return window\.shopMoreDedicatedFlashSale\(\)\}\)/);
  assert.match(html, /\.catch\(function\(error\)\{return shopMoreFlashSaleErrorView\(error\)\}\)/);
  assert.match(html, /route\.route==="flash-sale"\?shopMoreFlashSaleErrorView\(error\)/);
  assert.match(html, /We could not load the latest deals just now/);
  assert.match(html, /onclick="render\(true\)">Try again/);
});

test('Flash Sale post-render enhancements fail independently without replacing rendered deals with an error screen', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  assert.match(html, /function runShopMoreEnhancement\(name,callback\)\{try\{callback\(\)\}catch\(error\)\{console\.error/);
  assert.match(html, /runShopMoreEnhancement\("Flash Sale controls",function\(\)\{shopMoreFlashSaleBind\(\);shopMoreFlashSaleTick\(\)\}\)/);
  assert.match(html, /runShopMoreEnhancement\("event binding",bind\)/);
  assert.match(html, /runShopMoreEnhancement\("SEO metadata",syncShopMoreSEO\)/);
});
