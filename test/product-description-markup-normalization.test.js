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

test('homepage keeps the hero at the top and renders cached products without waiting for the network', () => {
  const sourceHtml = readHtml();
  const homeStart = sourceHtml.indexOf('function home()');
  const homeEnd = sourceHtml.indexOf('\\nfunction ', homeStart + 10);
  const home = sourceHtml.slice(homeStart, homeEnd);
  assert.ok(home.indexOf('hero hero-banner') < home.indexOf('lux-categories'), 'hero must remain in its original top position');
  assert.ok(home.indexOf('hero hero-banner') < home.indexOf('Popular right now'), 'hero must remain above product shelves');
  assert.ok(sourceHtml.includes('if(route.route==="home"){render(true);loadProducts().then(function(){render(false)})}else{render(true)}'), 'initial homepage render must not wait for the product network request');
  assert.ok(sourceHtml.includes('products.slice(0,8).map(function(p,index){return card(p,index<4)})'));
  assert.ok(sourceHtml.includes("function media(p,priority)"));
  assert.ok(sourceHtml.includes('fetchpriority="low"'));
});
test('product SEO metadata uses normalized plain text instead of raw supplier HTML', () => {
  const sourceHtml = readHtml();
  assert.ok(sourceHtml.includes('productDescriptionPlainText(p.description||("Buy "+p.title'));
});
