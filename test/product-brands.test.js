const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const read = (file) => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
const admin = read('admin.html');
const storefront = read('index.html');
const adminApi = read('api/admin/products.js');
const productsApi = read('api/products.js');
const migration = read('supabase/migrations/202612020001_product_brands.sql');

test('Admin can create and edit a product brand', () => {
  assert.match(admin, /<label>Brand<\/label><input name="brand" maxlength="80"/);
  assert.match(admin, /brand:String\(f\.get\('brand'\)\|\|' '\)\.trim\(\)/);
  assert.match(admin, /\[name=brand\]\)\.value=p\.brand\|\|''/);
});

test('Admin product API persists optional brand on create and update', () => {
  assert.match(adminApi, /brand:String\(b\.brand\|\|''\)\.trim\(\)\.slice\(0,80\)/);
  assert.match(adminApi, /if\(b\.brand!==undefined\)b\.brand=String\(b\.brand\)\.trim\(\)\.slice\(0,80\)/);
});

test('Public product feed includes brand metadata', () => {
  assert.match(productsApi, /select=id,slug,title,category,brand,price/);
  assert.match(storefront, /brand:String\(p\.brand\|\|''\)\.trim\(\)/);
});

test('Product page shows the Jumia-style brand row and links to that brand', () => {
  assert.match(storefront, /class="shopmore-product-brand"/);
  assert.match(storefront, /Brand:<\/span><a href="\/brand\//);
  assert.match(storefront, /Similar products from /);
});

test('Brand collection routes show products from the selected brand', () => {
  assert.match(storefront, /route:"brand",brandSlug:/);
  assert.match(storefront, /function brand\(\)/);
  assert.match(storefront, /brandSlug\(p\.brand\)===wanted/);
  assert.match(storefront, /route\.route==="brand"\?brand\(\)/);
});

test('Brand is optional and existing product rows receive a safe default', () => {
  assert.match(migration, /add column if not exists brand text not null default ''/);
  assert.match(storefront, /p\.brand\?/);
});
