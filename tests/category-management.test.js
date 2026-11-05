"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const root = path.resolve(__dirname, "..");
const admin = fs.readFileSync(path.join(root, "admin.html"), "utf8");
const storefront = fs.readFileSync(path.join(root, "index.html"), "utf8");
const addedCategories = ["Sports & Fitness","Phones & Accessories","Baby & Kids","Toys & Games","Automotive","Kitchen & Dining","Books & Stationery","Health & Personal Care"];

test("all expanded categories are available in the admin product form", () => {
  for (const category of addedCategories) {
    const escaped = category.replace(/&/g, "&amp;");
    assert.ok(admin.includes('<option value="' + escaped + '">' + escaped + '</option>'), "Admin category missing: " + category);
  }
});

test("expanded categories are present in storefront navigation and shop filtering", () => {
  for (const category of addedCategories) {
    assert.ok(storefront.includes('["' + category + '"'), "Storefront category missing: " + category);
  }
  assert.ok(storefront.includes('document.querySelectorAll("[data-filter]")'), "Shop filter click handler is missing");
  assert.ok(storefront.includes('window.addEventListener("hashchange"'), "Hash navigation renderer is missing");
  assert.ok(storefront.includes('p.category===route.category'), "Selected category is not applied to product filtering");
});
