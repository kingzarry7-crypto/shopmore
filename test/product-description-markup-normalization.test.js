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

test('real CJ product payload with repeated escapes and markdown image links is normalized', () => {
  const sourceHtml = readHtml();
  const start = sourceHtml.indexOf('function normalizeProductDescriptionMarkup(input)');
  const end = sourceHtml.indexOf('function productDescriptionForDisplay', start);
  const normalize = vm.runInNewContext(sourceHtml.slice(start, end) + '\nnormalizeProductDescriptionMarkup');
  const slash = String.fromCharCode(92);
  const escapedTag = (tag) => slash + slash + '<' + tag + '>';
  const escapedClose = (tag) => slash + slash + '</' + tag + '>';
  const imageUrl = 'https://cf.cjdropshipping.com/17182368/2406130734050321600.jpg';
  const source = [
    escapedTag('p'), escapedTag('b') + 'Overview:' + escapedClose('b') + escapedTag('br/') + escapedClose('p'),
    escapedTag('p') + 'Face import instrument' + escapedTag('br/') + 'IPL Rejuvenation/Sonic Vibration' + escapedClose('p'),
    '<img src=' + slash + '"[' + imageUrl + '](' + imageUrl + ')' + slash + '" style=' + slash + '"max-width:100%;' + slash + '"/>',
    '&lt;p&gt;Packing list:&lt;/p&gt;'
  ].join('');
  const result = normalize(source);
  assert.ok(result.includes('<p><b>Overview:</b><br/></p>'), 'escaped tags and closing tags should become real markup');
  assert.ok(result.includes('<p>Face import instrument<br/>IPL Rejuvenation/Sonic Vibration</p>'));
  assert.ok(result.includes('src="' + imageUrl + '"'), 'markdown-wrapped supplier image URL should become a plain HTTPS src');
  assert.ok(!result.includes(slash + '<'), 'repeated backslashes before tags should be removed');
  assert.ok(!result.includes('](' + imageUrl + ')'), 'markdown link syntax must not leak into the image src');
  assert.ok(result.includes('<p>Packing list:</p>'), 'HTML-entity-encoded tags should be decoded');
});


test('Deal of the Day and Flash Sale product detail normalize escaped CJ entities and image URLs', () => {
  const sourceHtml = readHtml();
  const start = sourceHtml.indexOf('function normalizeProductDescriptionMarkup(input)');
  const end = sourceHtml.indexOf('function productDescriptionForDisplay', start);
  const normalize = vm.runInNewContext(sourceHtml.slice(start, end) + '\nnormalizeProductDescriptionMarkup');
  const slash = String.fromCharCode(92);
  const imageUrl = 'https://cf.cjdropshipping.com/17182368/2406130734050321600.jpg';
  const source = [
    slash + '<p>' + slash + '<b>Overview:' + slash + '</b>' + slash + '<br/>' + slash + '</p>',
    slash + '<p>Color classification:' + slash + '&nbsp; English' + slash + '</p>',
    slash + '<p>Product size: 162mm' + slash + '*16.2mm' + slash + '</p>',
    '<img src="[' + imageUrl + '](' + imageUrl + ')" style="max-width:100%;"/>',
    '&amp;lt;p&amp;gt;Packing list:&amp;lt;/p&amp;gt;'
  ].join('');
  const result = normalize(source);
  assert.ok(result.includes('<p><b>Overview:</b><br/></p>'));
  assert.ok(result.includes('<p>Color classification:&nbsp; English</p>'));
  assert.ok(result.includes('<p>Product size: 162mm*16.2mm</p>'));
  assert.ok(result.includes('src="' + imageUrl + '"'));
  assert.ok(result.includes('<p>Packing list:</p>'));
  assert.ok(!result.includes(slash + '&nbsp;'));
  assert.ok(!result.includes('](' + imageUrl + ')'));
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
  assert.ok(home.indexOf('gadgetAdvertisingHeroMarkup(products)') >= 0, 'clean gadget advertising hero must remain at the top of the homepage');
  assert.ok(home.indexOf('gadgetAdvertisingHeroMarkup(products)') < home.indexOf('<section class="lux-categories"'), 'hero must appear before the category shortcuts');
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
  assert.ok(!/await\s+loadProducts\s*\(/.test(startup), 'initial homepage render must not await the product network request');
  assert.ok(sourceHtml.includes('cache:"default",priority:"high"'), 'product API fetch should use normal HTTP caching and high priority');
  assert.ok(home.includes('shopMorePopularProducts(products).slice(0,4)'), 'homepage should render the compact featured product row');
  assert.ok(home.includes('shopMorePopularProducts(products).slice(0,4)'), 'homepage should keep the featured product shelf compact');
  assert.ok(!home.includes('shopMoreNewArrivals(products).slice(0,10)'), 'legacy ten-item new-arrivals panel should not return to the simplified homepage');
  assert.ok(sourceHtml.includes("function media(p,priority)"));
  assert.ok(sourceHtml.includes('fetchpriority="high"'));
});

test('product SEO metadata uses normalized plain text instead of raw supplier HTML', () => {
  const sourceHtml = readHtml();
  assert.ok(sourceHtml.includes('productDescriptionPlainText(p.description||("Buy "+p.title'));
});


test('Flash Sale diffuser CJ payload removes escaped tags, entities, and markdown image wrappers', () => {
  const sourceHtml = readHtml();
  const start = sourceHtml.indexOf('function normalizeProductDescriptionMarkup(input)');
  const end = sourceHtml.indexOf('function productDescriptionForDisplay', start);
  const normalize = vm.runInNewContext(sourceHtml.slice(start, end) + '\nnormalizeProductDescriptionMarkup');
  const slash = String.fromCharCode(92);
  const imageUrls = [
    'https://cf.cjdropshipping.com/e2b35411-99ce-476e-8da9-e34b354794b8.jpg',
    'https://cf.cjdropshipping.com/22b12e78-6d26-4317-9a5e-53228fddf1c8.jpg',
    'https://cf.cjdropshipping.com/b7be219e-4d63-4fcf-8604-8d0ad6a2e0fd.jpg'
  ];
  const source = [
    slash + '<p>' + slash + '<span style="background-color: rgb(194, 79, 74);">The carriers that support self-pickup with official logistics waybills are: USPS, FedEx, UPS.' + slash + '<br/>' + slash + '<br/>' + slash + '&nbsp;official logistics waybill: generating a USPS waybill is charged according to the labeled price, while generating UPS or FedEx requires an additional $2.' + slash + '</span>' + slash + '</p>',
    slash + '<p>Package size' + slash + '<br/>' + slash + '<br/>Length (cm): 20.4' + slash + '<br/>' + slash + '<br/>Width (cm): 10.4' + slash + '<br/>' + slash + '<br/>Height (cm): 12' + slash + '<br/>' + slash + '<br/>Weight (kg): 0.53' + slash,
    ...imageUrls.map(url => '<img src="[' + url + '](' + url + ')" style="max-width:100%;" contenteditable="false"/>'),
    slash + '</p>'
  ].join('');
  const result = normalize(source);
  assert.ok(result.includes('<span style="background-color: rgb(194, 79, 74);">'));
  assert.ok(result.includes('&nbsp;official logistics waybill:'));
  assert.ok(result.includes('Length (cm): 20.4<br/>'));
  for (const url of imageUrls) {
    assert.ok(result.includes('src="' + url + '"'), 'supplier image src should be a plain HTTPS URL');
  }
  assert.ok(!result.includes(slash + '<'));
  assert.ok(!result.includes(slash + '&nbsp;'));
  assert.ok(!result.includes(']('));
});


test('Flash Sale Deal of the Day renders the sanitized rich product description', () => {
  const flashSale = fs.readFileSync(path.join(__dirname, '..', 'assets', 'flash-sale-page.js'), 'utf8');
  assert.match(flashSale, /function dealDescriptionMarkup\(p\)/);
  assert.match(flashSale, /sanitizeProductDescriptionHtml\(productDescriptionForDisplay\(description,p\)\)/);
  assert.match(flashSale, /<div class="sm-fsale-deal-description">'\+dealDescriptionMarkup\(f\)\+'/);
  assert.doesNotMatch(flashSale, /esc\(f\.description\|\|"Limited-time special price/);
  const helperStart = flashSale.indexOf('function dealDescriptionMarkup(p)');
  const helperEnd = flashSale.indexOf('function ratingMarkup', helperStart);
  assert.ok(helperStart >= 0 && helperEnd > helperStart, 'Flash Sale description helper should be defined');
  const product = { description: 'escaped supplier HTML', id: 'diffuser-1' };
  let receivedProduct = null;
  const rendered = vm.runInNewContext(
    flashSale.slice(helperStart, helperEnd) + '\ndealDescriptionMarkup(product)',
    {
      product,
      esc: value => 'ESCAPED:' + value,
      productDescriptionForDisplay: (description, item) => {
        receivedProduct = item;
        return '<p>Normalized supplier details</p>';
      },
      sanitizeProductDescriptionHtml: markup => '<p>Safe supplier details</p>'
    }
  );
  assert.equal(receivedProduct, product);
  assert.equal(rendered, '<p>Safe supplier details</p>');
});
