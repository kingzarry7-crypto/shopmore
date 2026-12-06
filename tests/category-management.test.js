"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const root = path.resolve(__dirname, "..");
const admin = fs.readFileSync(path.join(root, "admin.html"), "utf8");
const storefront = fs.readFileSync(path.join(root, "index.html"), "utf8");
const addedCategories = ["Sports & Fitness","Phones & Accessories","Baby & Kids","Toys & Games","Automotive","Kitchen & Dining","Books & Stationery","Health & Personal Care"];

test("all expanded categories are defined in the shared admin taxonomy used by product and promotion forms", () => {
  for (const category of addedCategories) {
    const escaped = category.replace(/&/g, "&amp;");
    assert.ok(admin.includes("'"+category+"'") && admin.includes("SHOPMORE_PRODUCT_CATEGORIES"), "Admin category taxonomy missing: " + category);
  }
  assert.equal((admin.match(/adminCategoryOptions\(\)/g) || []).length, 2, "Product and promotion forms must both use the shared category options");
  assert.ok(admin.includes("...SHOPMORE_PRODUCT_CATEGORIES,...legacyCategories"), "Sales reports should list all current departments while retaining historical product categories");
  assert.equal((admin.match(/adminCategoryOptions\\(\\)/g) || []).length, 3, "Product, promotion create and promotion edit forms must share the category list");
  assert.ok(admin.includes("...SHOPMORE_PRODUCT_CATEGORIES,...legacyCategories"), "Sales reports should list current departments and retain existing historic product names");

});

test("expanded categories are present in storefront navigation and shop filtering", () => {
  for (const category of addedCategories) {
    assert.ok(storefront.includes('["' + category + '"'), "Storefront category missing: " + category);
  }
  assert.ok(storefront.includes('document.querySelectorAll("[data-filter]")'), "Shop filter click handler is missing");
  assert.ok(storefront.includes('window.addEventListener("hashchange"'), "Hash navigation renderer is missing");
  assert.ok(storefront.includes('p.category===route.category'), "Selected category is not applied to product filtering");
});
