const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');

test('supplier descriptions normalize escaped HTML and markdown-wrapped image URLs', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  const match = html.match(/function normalizeProductDescriptionMarkup\(input\)\{[\s\S]*?\n\}/);
  assert.ok(match, 'description markup normalizer should exist');
  const normalize = vm.runInNewContext(match[0] + '\nnormalizeProductDescriptionMarkup');
  const source = String.raw`\\<p>\\<b>Overview:\\</b>\\<br/>Face import instrument\\</p><img src="[https://cf.cjdropshipping.com/item.jpg](https://cf.cjdropshipping.com/item.jpg)" />`;
  const result = normalize(source);
  assert.match(result, /<p><b>Overview:<\/b><br\/>Face import instrument<\/p>/);
  assert.match(result, /src="https:\/\/cf\.cjdropshipping\.com\/item\.jpg"/);
  assert.doesNotMatch(result, /\\<p|\]\(https:\/\//);
});

test('product descriptions render only validated HTTPS supplier images', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  assert.match(html, /function sanitizeProductDescriptionHtml\(input\)[\s\S]*?normalizeProductDescriptionMarkup\(input\)/);
  assert.match(html, /url\.protocol!=="https:"\|\|url\.username\|\|url\.password/);
  assert.match(html, /return '<img src="'\+esc\(url\.href\)/);
  assert.match(html, /function productDescriptionImageUrls\(input\)[\s\S]*?normalizeProductDescriptionMarkup\(input\)/);
});
