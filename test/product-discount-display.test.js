const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
const admin = read('admin.html');
const storefront = read('index.html');

test('admin can set an individual product discount and preview its sale price', () => {
  assert.match(admin, /name="discount_percent"/);
  assert.match(admin, /name="old_price"/);
  assert.match(admin, /function syncProductDiscount\(event\)/);
  assert.match(admin, /Math\.round\(regular\*\(1-percent\/100\)\*100\)\/100/);
  assert.match(admin, /customers pay '\+money\(sale\)\+' instead of '\+money\(regular\)/);
  assert.match(admin, /Product-level discounts currently apply only to products without selectable variants/);
});

test('admin editing restores the existing product discount percentage', () => {
  assert.match(admin, /Math\.round\(\(1-Number\(p\.price\)\/Number\(p\.old_price\)\)\*1000\)\/10/);
  assert.match(admin, /discount_percent'\)\.disabled=Array\.isArray\(p\.variants\)&&p\.variants\.length>0/);
});

test('product cards display the saved sale price, crossed-out regular price and discount badge', () => {
  assert.match(storefront, /class="sale-percent"/);
  assert.match(storefront, /Math\.round\(\(1-Number\(p\.price\)\/Number\(p\.oldPrice\)\)\*100\)\+'% OFF'/);
  assert.match(storefront, /discountPercent\?'<span class="sale-percent">/);
  assert.match(storefront, /route\.category==="Deals"&&Number\(p\.oldPrice\|\|0\)>Number\(p\.price\|\|0\)/);
});
