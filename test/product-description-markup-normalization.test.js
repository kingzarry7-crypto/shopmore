const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');

const html = () => fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');

test('supplier descriptions normalize escaped HTML and markdown-wrapped image URLs', () => {
  const sourceHtml = html();
  const match = sourceHtml.match(/function normalizeProductDescriptionMarkup\\(input\\)\\{[\\s\\S]*?\\n\\}/);
  assert.ok(match, 'description markup normalizer should exist');
  const normalize = vm.runInNewContext(match[0] + '\\nnormalizeProductDescriptionMarkup');
  const source = String.raw`\\<p>\\<b>Overview:\\</b>\\<br/>Face import instrument\\</p><img src="[https://cf.cjdropshipping.com/item.jpg](https://cf.cjdropshipping.com/item.jpg)" />`;
  const result = normalize(source);
  assert.match(result, /<p><b>Overview:<\\/b><br\\/>Face import instrument<\\/p>/);
  assert.match(result, /src="https:\\/\\/cf\\.cjdropshipping\\.com\\/item\\.jpg"/);
  assert.doesNotMatch(result, /\\\\<p|\\]\\(https:\\/\\//);
});

test('product descriptions allow only validated HTTPS supplier images', () => {
  const sourceHtml = html();
  assert.match(sourceHtml, /function sanitizeProductDescriptionHtml\\(input\\)[\\s\\S]*?normalizeProductDescriptionMarkup\\(input\\)/);
  assert.match(sourceHtml, /url\\.protocol!==\"https:\"\\|\\|url\\.username\\|\\|url\\.password/);
  assert.match(sourceHtml, /return '<img src=\"'\\+esc\\(url\\.href\\)/);
  assert.match(sourceHtml, /function productDescriptionImageUrls\\(input\\)[\\s\\S]*?normalizeProductDescriptionMarkup\\(input\\)/);
});

test('homepage waits for product data and places product listings before the hero', () => {
  const sourceHtml = html();
  const homeStart = sourceHtml.indexOf('function home()');
  const homeEnd = sourceHtml.indexOf('\\nfunction ', homeStart + 10);
  const home = sourceHtml.slice(homeStart, homeEnd);
  assert.ok(home.indexOf('Popular right now') < home.indexOf('heroMarkup'), 'popular products must precede the hero in document order');
  assert.match(sourceHtml, /if\\(route\\.route===\"home\"\\)\\{loadProducts\\(\\)\\.then\\(function\\(\\)\\{render\\(true\\)\\}\\)\\}else\\{render\\(true\\)\\}/);
});
