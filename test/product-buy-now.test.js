const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');

test('product detail provides Buy Now alongside Add to cart and disables sold-out variants', () => {
  const html = fs.readFileSync('index.html', 'utf8');
  const start = html.indexOf('function detail()');
  const end = html.indexOf('function cartPage()', start);
  const detail = html.slice(start, end);
  assert.ok(detail.includes('data-buy-now='));
  assert.ok(detail.includes('Buy now →'));
  assert.ok(detail.includes('data-detail-add='));
  assert.ok(detail.includes('variantSoldOut'));
  assert.ok(detail.includes('disabled'));
});

test('Buy Now creates a single-item cart with the selected variant and opens checkout', () => {
  const html = fs.readFileSync('index.html', 'utf8');
  assert.ok(html.includes('document.querySelectorAll("[data-buy-now]")'));
  assert.ok(html.includes('variantId:selected?selected.id:""'));
  assert.ok(html.includes('variantLabel:label'));
  assert.ok(html.includes('selectedProductVariant(p,selection)'));
  assert.ok(html.includes('navigateToCheckout()'));
  assert.ok(html.includes('async function checkout()'));
});

test('homepage option sheet requires explicit selection before adding without navigating away', () => {
  const html = fs.readFileSync('index.html', 'utf8');
  assert.match(html, /function productHasSelectableOptions\(product\)[\s\S]*?variantAttributeGroups\(product\)\.length[\s\S]*?product\.options[\s\S]*?product\.colors/);
  assert.match(html, /function handleHomepageQuickAdd\(id,source\)[\s\S]*?if\(productHasSelectableOptions\(product\)\)[\s\S]*?openHomepageCartSheet\(id,source\)[\s\S]*?return;[\s\S]*?add\(id,1,source\)/);
  assert.match(html, /if\(addButton\)addButton\.onclick=function\(\)\{var c=picked\[id\]\|\|\{qty:1\},selectionError=validateProductSelection\(p,c\);if\(selectionError\)\{toast\(selectionError\)/);\n  assert.doesNotMatch(html, /if\(addButton\)addButton\.onclick=function\(\)\{if\(productHasSelectableOptions\(p\)\)\{closeHomepageCartSheet\(\);window\.location\.href/);\n  assert.match(html, /function openHomepageCartSheet\(id,source\)[\s\S]*?picked\[id\]=\{qty:1,attributes:\{\},size:"",color:""\}/);
  assert.match(html, /handleHomepageQuickAdd\(button\.dataset\.add,button\)/);
  assert.match(html, /handleHomepageQuickAdd\(b\.dataset\.add,b\)/);
});

test('products with variants require every option before add, Buy Now, or WhatsApp order', () => {
  const html = fs.readFileSync('index.html', 'utf8');
  assert.ok(html.includes('function validateProductSelection(product,selection)'));
  assert.ok(html.includes('groups.every(function(group){return String(attributes[group.name]||\'\').trim().length>0})'));
  assert.match(html, /function add\(id,n,source\)[\s\S]*?validateProductSelection\(p,c\)/);
  assert.match(html, /data-whatsapp-order[\s\S]*?validateProductSelection\(product,selection\)/);
  assert.match(html, /data-buy-now[\s\S]*?validateProductSelection\(p,selection\)/);
});

test('variant controls do not preselect the first available size or colour', () => {
  const html = fs.readFileSync('index.html', 'utf8');
  assert.ok(html.includes('var chosen=Object.assign({},selection&&selection.attributes||{});'));
  assert.ok(html.includes('var c=picked[p.id]||{size:"",color:"",qty:1};'));
  assert.ok(html.includes('if(!complete){picked[id]=Object.assign({},picked[id]||{qty:1},{variantId:"",attributes:current})'));
});

test('checkout API rejects a product with variants when no variant id was submitted', () => {
  const api = fs.readFileSync('api/orders.js', 'utf8');
  assert.match(api, /if\s*\(!variantId\s*&&\s*\(variantsByProduct\.get\(String\(p\.id\)\)\s*\|\|\s*\[\]\)\.length\)\s*\{\s*throw new Error\('Choose an available option for '\s*\+\s*p\.title\)/);
});
