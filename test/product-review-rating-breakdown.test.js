'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const html = fs.readFileSync('index.html', 'utf8');

test('product detail has no share action while product cards retain sharing', () => {
  assert.doesNotMatch(html, /class="product-share-detail"/);
  assert.match(html, /class="product-share-icon"[^>]*data-share-product=/);
});

test('customer review summary calculates average, counts and percentages from approved API rows', () => {
  assert.match(html, /id="product-reviews-average"/);
  assert.match(html, /id="product-reviews-total"/);
  assert.match(html, /id="product-review-breakdown"/);
  assert.match(html, /totalScore\s*\+=\s*rating/);
  assert.match(html, /average=total\?totalScore\/total:0/);
  assert.match(html, /counts\[rating\]\+\+/);
  assert.match(html, /total\?Math\.round\(count\/total\*100\):0/);
  assert.match(html, /No reviews yet\. Be the first to share your experience\./);
  assert.match(html, /product-review-breakdown-row/);
});
