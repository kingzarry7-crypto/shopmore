"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const html = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");

test("product detail uses the premium responsive layout", () => {
  for (const marker of [
    'class="container page shopmore-product-page"',
    'class="detail shopmore-product-layout"',
    'class="detail-gallery shopmore-product-gallery"',
    'class="detail-media shopmore-product-media"',
    'class="detail-buybox shopmore-product-buybox"',
    'class="shopmore-product-title"',
    'class="shopmore-product-actions"'
  ]) assert.ok(html.includes(marker), "Missing product detail marker: " + marker);
  assert.match(html, /shopmore-product-media #main-product-img\{[^}]*object-fit:contain!important/);
  assert.match(html, /@media\(max-width:768px\)\{[\s\S]*?\.shopmore-product-layout\{grid-template-columns:minmax\(0,1fr\)!important/);
  assert.match(html, /\.shopmore-product-actions\{position:sticky;bottom:8px/);
});

test("product detail keeps core shopping actions and review section", () => {
  assert.ok(html.includes('data-detail-add='));
  assert.ok(html.includes('data-buy-now='));
  assert.ok(html.includes('id="product-reviews"'));
  assert.ok(html.includes('class="lux-recommendations"'));
});
