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

test('zero-review rating overview is centered, larger and aligned on desktop and mobile', () => {
  assert.match(html, /shopmore-product-review-rating-centered-v2/);
  assert.match(html, /\.product-reviews-overview\{[\s\S]*?justify-items:center/);
  assert.match(html, /\.product-reviews-score\{[\s\S]*?justify-items:center/);
  assert.match(html, /\.product-review-breakdown\{[\s\S]*?margin:0 auto/);
  assert.match(html, /font-size:48px!important/);
  assert.match(html, /\.product-review-breakdown-track\{height:12px!important\}/);
});

test('product detail does not duplicate rating stars or a review count outside Customer reviews', () => {
  assert.doesNotMatch(html, /class="product-rating-summary"/);
  assert.doesNotMatch(html, /aria-label="Product rating"/);
  assert.doesNotMatch(html, /var ratingStars=/);
  assert.match(html, /<h2>Customer reviews<\/h2>/);
  assert.match(html, /class="product-reviews-score"/);
  assert.match(html, /class="product-rating-stars" aria-label="0 out of 5 stars"/);
});
