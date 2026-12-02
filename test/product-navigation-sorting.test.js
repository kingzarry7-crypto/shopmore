const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');

const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');

test('shop sorting handles featured, both price directions, and customer rating', () => {
  const match = html.match(/function productSortPrice\(product\)[\s\S]*?\nfunction shop\(\)/);
  assert.ok(match, 'shared product sorting helpers should be defined before shop rendering');
  const source = match[0].replace(/\nfunction shop\(\)$/, '');
  const helpers = vm.runInNewContext(source + '\n({ sortShopProducts, productSortPrice })');
  const products = [
    { id: 'a', price: 300, rating: 4.2 },
    { id: 'b', price: 100, rating: 4.9 },
    { id: 'c', price: 200, rating: 3.8 },
    { id: 'd', price: 500, rating: 4.5, variants: [
      { active: true, stock: 3, price: 80 },
      { active: true, stock: 0, price: 20 }
    ] }
  ];
  assert.deepEqual(Array.from(helpers.sortShopProducts(products, 'featured'), p => p.id), ['a', 'b', 'c', 'd']);
  assert.deepEqual(Array.from(helpers.sortShopProducts(products, 'price-low'), p => p.id), ['d', 'b', 'c', 'a']);
  assert.deepEqual(Array.from(helpers.sortShopProducts(products, 'price-high'), p => p.id), ['a', 'c', 'b', 'd']);
  assert.deepEqual(Array.from(helpers.sortShopProducts(products, 'rating'), p => p.id), ['b', 'd', 'a', 'c']);
});

test('shop rendering and in-place filter updates both use the same sorting helper', () => {
  assert.match(html, /list=sortShopProducts\(list,route\.sort\|\|"featured"\)/);
  assert.match(html, /var sort=document\.getElementById\("sort"\);if\(sort\)\{sort\.value=route\.sort;sort\.onchange=function\(\)/);
  assert.match(html, /sort\.value!==\"featured\"\)q\.set\(\"sort\",sort\.value\)/);
  assert.match(html, /function updateShopInPlace\(nextHash\)/);
});

test('clean product taps use the existing in-memory catalogue and show the zigzag route loader', () => {
  assert.match(html, /a\[href\^=\"\\/product\\/\"\]/);
  assert.match(html, /history\.pushState\(\{shopMoreRoute:true\},\"\",productHref\)/);
  assert.match(html, /route\.route===\"product\"\|\|route\.route===\"orders\"/);
  assert.match(html, /product:\"Loading product details…\"/);
  assert.match(html, /route\.route===\"product\"\?new Promise\(function\(resolve\)\{requestAnimationFrame/);
});
