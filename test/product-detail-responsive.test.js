const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const css = fs.readFileSync(require.resolve('../assets/product-detail.css'), 'utf8');
const worker = fs.readFileSync(require.resolve('../cloudflare/worker.mjs'), 'utf8');

test('product detail uses balanced columns and lets the image retain its proportions', () => {
  assert.match(css, /grid-template-columns:minmax\(0,1fr\) minmax\(0,1fr\)!important/);
  assert.match(css, /object-fit:contain!important/);
  assert.match(css, /aspect-ratio:1\/1/);
});

test('mobile product detail stacks content and wraps long titles cleanly', () => {
  assert.match(css, /@media\(max-width:720px\)/);
  assert.match(css, /grid-template-columns:minmax\(0,1fr\)!important/);
  assert.match(css, /overflow-wrap:anywhere/);
  assert.match(css, /line-height:1\.15!important/);
  assert.match(css, /position:static!important/);
});

test('Cloudflare injects the product detail stylesheet into storefront HTML responses', () => {
  assert.match(worker, /new HTMLRewriter\(\)/);
  assert.match(worker, /href="\/assets\/product-detail\.css"/);
  assert.match(worker, /injectProductDetailStyles\(await env\.ASSETS\.fetch\(request\)\)/);
});
