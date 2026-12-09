const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const html = fs.readFileSync(path.resolve(__dirname, '..', 'index.html'), 'utf8');

test('header search renders an accessible product suggestions panel', () => {
  assert.match(html, /id="shopmore-search-suggestions" class="shopmore-search-suggestions" hidden role="listbox"/);
  assert.match(html, /sbi\.oninput=function\(\)\{renderShopSearchSuggestions\(sbi\.value\)\}/);
  assert.match(html, /sbi\.onfocus=function\(\)\{renderShopSearchSuggestions\(sbi\.value\)\}/);
  assert.match(html, /data-search-suggestion/);
});

test('product search ranks matches across title, brand, category and description', () => {
  assert.match(html, /function normalizeShopSearchText\(value\)/);
  assert.match(html, /function shopSearchScore\(product,query\)/);
  assert.match(html, /var title=normalizeShopSearchText\(product&&product\.title\),category=normalizeShopSearchText\(product&&product\.category\),brand=normalizeShopSearchText\(product&&product\.brand\),description=normalizeShopSearchText\(product&&product\.description\)/);
  assert.match(html, /shopSearchTokenDistance\(token,candidate\)<=1/);
  assert.match(html, /function shopSearchMatches\(product,query\)/);
  assert.match(html, /function shopSearchSuggestions\(query\)/);
});

test('shop results and in-place searches use the same tolerant matcher and relevance ranking', () => {
  const shopStart = html.indexOf('function shop(){');
  const shopEnd = html.indexOf('function categoryHubProducts', shopStart);
  const shop = html.slice(shopStart, shopEnd);
  assert.match(shop, /shopSearchMatches\(p,q\)/);
  assert.match(shop, /shopSearchScore\(b,q\)-shopSearchScore\(a,q\)/);
  const inPlaceStart = html.indexOf('function updateShopInPlace(nextHash)');
  const inPlaceEnd = html.indexOf('function ', inPlaceStart + 10);
  const inPlace = html.slice(inPlaceStart, inPlaceEnd);
  assert.match(inPlace, /shopSearchMatches\(p,q\)/);
  assert.match(inPlace, /shopSearchScore\(b,q\)-shopSearchScore\(a,q\)/);
});

test('choosing a suggested product submits its exact catalogue name', () => {
  assert.match(html, /button\.setAttribute\("data-search-suggestion",String\(product\.title\|\|""\)\)/);
  assert.match(html, /sbi\.value=button\.getAttribute\("data-search-suggestion"\)\|\|"";sbx\.click\(\)/);
});

test('typo matching allows one inserted or deleted character in longer search words', () => {
  assert.match(html, /if\(a\.length>b\.length\)i\+\+;\s*else if\(b\.length>a\.length\)j\+\+/);
  assert.match(html, /if\(i<a\.length\|\|j<b\.length\)difference\+\+/);
});

test('search results use the same fuzzy title, brand, category and description matcher as suggestions', () => {
  assert.match(html, /function shopSearchMatches\(product,query\)\{return shopSearchScore\(product,query\)>=0\}/);
  const shopStart = html.indexOf('function shop(){');
  const shopEnd = html.indexOf('function categoryHubProducts', shopStart);
  const shop = html.slice(shopStart, shopEnd);
  assert.match(shop, /shopSearchMatches\(p,q\)/);
  const inPlaceStart = html.indexOf('function updateShopInPlace(nextHash)');
  const inPlaceEnd = html.indexOf('function ', inPlaceStart + 10);
  const inPlace = html.slice(inPlaceStart, inPlaceEnd);
  assert.match(inPlace, /shopSearchMatches\(p,q\)/);
});

test('search suggestions refresh after the catalogue finishes loading while the search field is focused', () => {
  assert.match(html, /productLoadPromise=request\(0\)\.finally\(function\(\)\{productLoadPromise=null;var searchBox=document\.getElementById\("search-box"\);if\(searchBox&&document\.activeElement===searchBox\)renderShopSearchSuggestions\(searchBox\.value\)\}\)/);
});

test('search suggestions use a white ShopMore panel with readable dark text', () => {
  assert.match(html, /<style id="shopmore-product-search-autocomplete-v3">/);
  assert.match(html, /#app \.shopmore-search-suggestions\{[^}]*background:#fff!important;color:#17231d!important/);
  assert.match(html, /#app \.shopmore-search-suggestion\{[^}]*background:#fff!important;color:#17231d!important/);
  assert.match(html, /#app \.shopmore-search-suggestion-copy strong\{[^}]*color:#17231d!important/);
  assert.match(html, /#app \.shopmore-search-suggestion-meta\{[^}]*color:#667085!important/);
  assert.match(html, /#app \.shopmore-search-suggestion-price\{[^}]*color:#168052!important/);
});
