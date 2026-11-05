const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');

test('product detail provides Buy Now alongside Add to cart', () => {
  const html = fs.readFileSync('index.html', 'utf8');
  const start = html.indexOf('function detail()');
  const end = html.indexOf('function cartPage()', start);
  const detail = html.slice(start, end);
  assert.ok(detail.includes('data-buy-now='));
  assert.ok(detail.includes('>Buy now →</button>'));
  assert.ok(detail.includes('data-detail-add='));
});

test('Buy Now creates a single-item cart with selected options and opens checkout', () => {
  const html = fs.readFileSync('index.html', 'utf8');
  assert.ok(html.includes('document.querySelectorAll("[data-buy-now]")'));
  assert.ok(html.includes('cart=[{key:[id,selection.size||"",selection.color||""].join("|"),id:id,size:selection.size||"",color:selection.color||"",qty:qty,price:Number(p.price)}]'));
  assert.ok(html.includes('location.hash="#/checkout"'));
  assert.ok(html.includes('async function checkout()'));
});
