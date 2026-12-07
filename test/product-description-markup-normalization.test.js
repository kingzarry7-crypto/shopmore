const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');

const readHtml = () => fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');

test('supplier descriptions normalize escaped HTML and markdown-wrapped image URLs', () => {
  const sourceHtml = readHtml();
  const start = sourceHtml.indexOf('function normalizeProductDescriptionMarkup(input)');
  const end = sourceHtml.indexOf('function productDescriptionForDisplay', start);
  assert.ok(start >= 0 && end > start, 'description markup normalizer should exist');
  const normalize = vm.runInNewContext(sourceHtml.slice(start, end) + '\nnormalizeProductDescriptionMarkup');
  const slash = String.fromCharCode(92);
  const source = slash + '<p>' + slash + '<b>Overview:' + slash + '</b>' + slash + '<br/>Face import instrument' + slash + '</p><img src="[https://cf.cjdropshipping.com/item.jpg](https://cf.cjdropshipping.com/item.jpg)" />';
  const result = normalize(source);
  assert.ok(result.includes('<p><b>Overview:</b><br/>Face import instrument</p>'));
  assert.ok(result.includes('src="https://cf.cjdropshipping.com/item.jpg"'));
  assert.ok(!result.includes(slash + '<p'));
  assert.ok(!result.includes('](https://'));
});

test('product descriptions allow only validated HTTPS supplier images', () => {
  const sourceHtml = readHtml();
  assert.ok(sourceHtml.includes('parseFromString(normalizeProductDescriptionMarkup(input),"text/html")'));
  assert.ok(sourceHtml.includes('url.protocol!=="https:"||url.username||url.password'));
  assert.ok(sourceHtml.includes('loading="lazy" decoding="async"'));
  assert.ok(sourceHtml.includes('function productDescriptionImageUrls(input)'));
});

test('homepage keeps its hero at the top while loading cached products immediately and refreshing them', () => {
  const sourceHtml = readHtml();
  const homeStart = sourceHtml.indexOf('function home()');
  const homeEnd = sourceHtml.indexOf('\\nfunction ', homeStart + 10);
  const home = sourceHtml.slice(homeStart, homeEnd);
  assert.ok(home.indexOf('<section class="hero hero-banner"') < home.indexOf('Popular right now'), 'hero must remain in its original top position');
  assert.ok(!sourceHtml.includes("'+heroMarkup+'"), 'hero must not be relocated through a deferred markup variable');
  assert.ok(sourceHtml.includes('var cachedHomeProducts=readCachedProducts()'));
  assert.ok(sourceHtml.includes('products=cachedHomeProducts;productsLoaded=true'));
  const startupStart = sourceHtml.indexOf('if(route.route==="home"){var cachedHomeProducts=readCachedProducts()');
  const startupEnd = sourceHtml.indexOf('Promise.all([config(),loadProducts()])', startupStart);
  assert.ok(startupStart >= 0 && startupEnd > startupStart, 'homepage startup should have a dedicated immediate-render path');
  const startup = sourceHtml.slice(startupStart, startupEnd);
  const cacheRestore = startup.indexOf('products=cachedHomeProducts;productsLoaded=true');
  const firstRender = startup.indexOf('render(true)');
  const backgroundRefresh = startup.indexOf('loadProducts().then(function(){render(false)})');
  assert.ok(cacheRestore >= 0 && cacheRestore < firstRender, 'cached products must be restored before the first homepage render');
  assert.ok(firstRender >= 0 && backgroundRefresh > firstRender, 'homepage must render before starting the background catalogue refresh');
  assert.ok(!/await\\s+loadProducts\\s*\\(/.test(startup), 'initial homepage render must not await the product network request');
  assert.ok(sourceHtml.includes('cache:"default",priority:"high"'), 'product API fetch should use normal HTTP caching and high priority');
  assert.ok(sourceHtml.includes('products.slice(0,8).map(function(p,index){return card(p,index<4)})'));
  assert.ok(sourceHtml.includes("function media(p,priority)"));
  assert.ok(sourceHtml.includes('fetchpriority="high"'));
});

test('product SEO metadata uses normalized plain text instead of raw supplier HTML', () => {
  const sourceHtml = readHtml();
  assert.ok(sourceHtml.includes('productDescriptionPlainText(p.description||("Buy "+p.title'));
});
