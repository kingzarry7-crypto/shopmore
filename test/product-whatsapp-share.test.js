const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');

test('product cards retain universal sharing without a redundant detail-page share action', () => {
  const html = fs.readFileSync('index.html', 'utf8');
  assert.ok(html.includes('function shareProduct(id)'));
  assert.ok(html.includes('navigator.share(data)'));
  assert.ok(html.includes('function copyProductLink(url)'));
  assert.ok(html.includes('data-share-product='));
  assert.ok(html.includes('class="product-share-icon"'));
  assert.ok(!html.includes('class="product-share-detail"'));
  assert.ok(html.includes('Product link copied. Share it anywhere!'));
  assert.ok(!html.includes('shopmore-share-whatsapp'));
  // Referral links now include WhatsApp sharing; product sharing remains universal and separate.
});
