const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

test('product links navigate to clean /product/:slug URLs instead of hash routes', () => {
  const source = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  assert.match(source, /function navigateProductPath\(slug\)/);
  assert.match(source, /var nextPath="\/product\/"+encodeURIComponent\(String\(slug\|\|""\)\.trim\(\)\)/);
  assert.match(source, /history\.pushState\(\{shopMoreRoute:true,productSlug:String\(slug\)\},"",nextPath\)/);
  assert.match(source, /if\(productSlug\.trim\(\)\)\{e\.preventDefault\(\);navigateProductPath\(productSlug\);return\}/);
  assert.doesNotMatch(source, /if\(productSlug\.trim\(\)\)\{e\.preventDefault\(\);navigateHash\("#\/product\//);
});

test('product SEO canonical and analytics page paths use the clean pathname', () => {
  const source = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  assert.match(source, /canonical\.href="https:\/\/shopmore\.best"\+\(p\?"\/product\/"+encodeURIComponent\(p\.slug\)/);
  assert.match(source, /page_path:location\.pathname\+location\.search/);
  assert.match(source, /window\.gtag\("event","view_item"/);
});
