const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");
const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
const css = fs.readFileSync(path.join(root, "assets", "premium.css"), "utf8");

test("bottom navigation opens Categories after Home while top product search remains available", () => {
  assert.match(html, /<a href="#\/"[^>]*>⌂<small>Home<\/small><\/a><a href="#\/categories" aria-label="Categories">[\s\S]*?<small>Categories<\/small><\/a>/);
  assert.match(html, /id="search-box" type="search" placeholder="Search products"/);
  assert.match(html, /id="search-button" type="button" aria-label="Search"/);
  assert.match(html, /href="#\/categories" aria-label="Categories"/);
  assert.equal((html.match(/class="shopmore-category-nav-icon"/g) || []).length, 2, "Initial and cached-fallback navigation must use the custom SVG icon");
  assert.ok(!html.includes('<span aria-hidden="true">▦</span>'), "Platform-dependent text grid glyph must be removed");
  assert.doesNotMatch(html, /<a href="\/shop" aria-label="Search">⌕<small>Search<\/small><\/a>/);
});

test("category route supports selected departments and renders the new hub", () => {
  assert.match(html, /parts\[0\]==="categories"\)return\{route:"categories",category:q\.get\("category"\)\|\|"For you"\}/);
  assert.match(html, /route\.route==="categories"\?categoriesPage\(\)/);
  assert.match(html, /route\.route==="categories"\|\|/);
  assert.match(html, /var productDataReady=\(route\.route==="product"\|\|route\.route==="shop"\|\|route\.route==="categories"\)&&productsLoaded/);
  assert.match(html, /route\.route==="categories"\?\(productDataReady\?Promise\.resolve\(categoriesPage\(\)\):loadProducts\(\)\.then\(categoriesPage\)\)/);
  assert.match(html, /categories:"Loading categories…"/);
  assert.match(html, /function categoriesPage\(\)/);
  assert.match(html, /shopmore-category-sidebar/);
  assert.match(html, /shopmore-category-tiles/);
  assert.match(html, /shopmore-category-inspiration/);
  assert.match(html, /CATS\.map\(categoryHubTile\)/);
  assert.doesNotMatch(html, /<div class="filters">/);
});

test("category hub uses existing product data for circular recommendations and category listings", () => {
  assert.match(html, /function categoryHubProducts\(category\)/);
  assert.match(html, /function categoryHubImage\(product\)/);
  assert.match(html, /matches\.slice\(0,12\)\.map\(card\)/);
  assert.match(html, /products\.slice\(0,4\)\.map\(card\)/);
  assert.match(html, /No products in this category yet/);
});

test("category hub stays inside the viewport on phones and expands on larger screens", () => {
  assert.match(css, /\.shopmore-category-hub\{\s*display:grid;grid-template-columns:minmax\(96px,27%\) minmax\(0,1fr\)/);
  assert.match(css, /grid-template-columns:repeat\(3,minmax\(0,1fr\)\)/);
  assert.match(css, /@media\(min-width:760px\)/);
  assert.match(css, /@media\(max-width:359px\)/);
  assert.match(css, /min-width:0/);
  assert.match(css, /max-width:100%/);
  assert.ok(css.includes("#app .lux-header>.lux-cats{display:none!important}"));
  assert.ok(css.includes(".shopmore-category-nav-icon-accent"), "Gold magnifier styling is required");
  assert.ok(html.includes('class="shopmore-category-nav-icon-handle"'), "Gold magnifier handle must be present");
  assert.ok(css.includes("shape-rendering:geometricPrecision"), "Category icon should render crisply as a vector");
  assert.ok(css.includes('data-shopmore-route="categories"') && css.includes(".lux-footer{display:none!important}"));
});

test("the PWA shell cache is bumped for the category navigation release", () => {
  const worker = fs.readFileSync(path.join(root, "service-worker.js"), "utf8");
  assert.match(worker, /shopmore-pwa-v\d+-view-all-products-shimmer/);
});
