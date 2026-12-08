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

test('product links use native clean URLs and direct product routes show the zigzag loader', () => {
  assert.ok(html.split('href="/product/').length - 1 >= 5);
  assert.ok(!html.includes('href="#/product/'));
  assert.ok(!html.includes('a[href^="/product/"]'));
  assert.match(html, /if\(clean\[0\]==="product"\)return\{route:"product",slug:safeDecodeRoutePart\(clean\.slice\(1\)\.join\("\/"\)\)\}/);
  assert.match(html, /isAsyncRoute=route\.route==="product"/);
  assert.match(html, /route\.route==="categories"/);
  assert.match(html, /route\.route==="account"/);
  assert.match(html, /route\.route==="account-section"/);
  assert.doesNotMatch(html, /route\.route==="orders"/);
  assert.match(html, /product:"Loading product details…"/);
});
