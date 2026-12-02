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
  assert.match(admin, /customers pay/);
  assert.match(admin, /Product-level discounts currently apply only to products without selectable variants/);
});

test('admin editing restores the existing product discount percentage', () => {
  assert.match(admin, /Math\.round\(\(1-Number\(p\.price\)\/Number\(p\.old_price\)\)\*1000\)\/10/);
  assert.ok(admin.includes("f.querySelector('[name=discount_percent]').disabled=Array.isArray(p.variants)&&p.variants.length>0"));
});

test('product cards keep the saved product price and show the crossed-out old price first', () => {
  assert.match(storefront, /class="sale-percent"/);
  assert.match(storefront, /shownPrice=cardPrice/);
  assert.match(storefront, /struckPrice=Number\(p\.oldPrice\)>cardPrice\?Number\(p\.oldPrice\):0/);
  assert.ok(storefront.indexOf('money(struckPrice)')<storefront.indexOf('money(shownPrice)'));
  assert.match(storefront, /route\.category==="Deals"&&\(Number\(p\.oldPrice\|\|0\)>Number\(p\.price\|\|0\)\|\|\(Array\.isArray\(p\.promotions\)&&p\.promotions\.length>0\)\)/);
});

test('active category and selected-product promotions are attached to matching storefront products', () => {
  const api = read('api/products.js');
  assert.ok(api.includes("/rest/v1/promotions?select="));
  assert.ok(api.includes("p.scope==='all'"));
  assert.ok(api.includes("p.scope==='category'&&Array.isArray(p.categories)&&p.categories.includes(String(product.category||''))"));
  assert.ok(api.includes("p.scope==='products'&&Array.isArray(p.product_ids)"));
  assert.ok(api.includes("starts_at"));
  assert.ok(api.includes("ends_at"));
  assert.ok(api.includes("promotions:matching"));
});

test('category promotions can be selected from the store category options and include future products', () => {
  assert.match(admin, /name="categories" multiple/);
  assert.match(admin, /New products added to a selected category are included automatically/);
  assert.ok(admin.includes("selectedOptions).map(x=>x.value)"));
});

test('automatic promotions show percentage text without replacing product prices', () => {
  assert.match(storefront, /function productPromotion\(p,basePrice\)/);
  assert.match(storefront, /var canShowPrice=false/);
  assert.match(storefront, /var label=promo\.discount_type==='percentage'\?Number\(promo\.discount_value\)\+'% OFF'/);
  assert.match(storefront, /promoDeal=productPromotion\(p,cardPrice\),shownPrice=cardPrice/);
  assert.match(storefront, /campaignDeal=productPromotion\(p,displayPrice\),discountPercent=Number\(p\.oldPrice\)>displayPrice/);
  assert.doesNotMatch(storefront, /campaignShownPrice|OFF AT CHECKOUT/);
  const detailPriceStart=storefront.indexOf("'<div class=\"price-row\" style=\"display:flex;align-items:baseline");
  const detailPriceMarkup=storefront.slice(detailPriceStart,detailPriceStart+1100);
  assert.ok(detailPriceMarkup.indexOf('money(p.oldPrice)')<detailPriceMarkup.indexOf('money(displayPrice)'));
});

test('discount label is red text only with a breathing animation and no badge panel', () => {
  const css = storefront.match(/\.sale-percent\{[^}]+\}/);
  assert.ok(css);
  assert.match(css[0], /color:#dc2626/);
  assert.match(css[0], /background:transparent/);
  assert.match(css[0], /animation:shopmoreDiscountBreath/);
  assert.doesNotMatch(css[0], /background:#|border-radius:999px|padding:3px 7px/);
  assert.match(storefront, /@keyframes shopmoreDiscountBreath/);
  assert.match(storefront, /prefers-reduced-motion:reduce/);
});
