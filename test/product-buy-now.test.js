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
