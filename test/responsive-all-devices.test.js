const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const storefront = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const admin = fs.readFileSync(path.join(root, 'admin.html'), 'utf8');
const responsiveMarker = 'shopmore-cross-device-layout';
const responsiveStart = storefront.indexOf(responsiveMarker);
const responsiveCss = responsiveStart >= 0
  ? storefront.slice(responsiveStart, storefront.indexOf('</style>', responsiveStart))
  : '';

test('storefront has responsive breakpoints for small phones, phones and larger screens', () => {
  assert.notEqual(responsiveStart, -1, 'responsive layout layer is present');
  assert.match(responsiveCss, /@media\s*\(max-width:\s*359px\)/);
  assert.match(responsiveCss, /@media\s*\(max-width:\s*767px\)/);
  assert.match(responsiveCss, /@media\s*\(min-width:\s*900px\)/);
  assert.match(responsiveCss, /@media\\(min-width:768px\\) and \\(max-width:899px\\)/);
  assert.match(responsiveCss, /grid-template-columns:repeat\\(3,minmax\\(0,1fr\\)\\)!important/);
  assert.match(responsiveCss, /grid-template-columns:repeat\\(4,minmax\\(0,1fr\\)\\)!important/);
});

test('storefront grids and controls can shrink without changing specialized inputs', () => {
  assert.match(responsiveCss, /repeat\(2,minmax\(0,1fr\)\)/);
  assert.match(responsiveCss, /grid-template-columns:minmax\(0,1fr\)/);
  assert.match(responsiveCss, /min-width:0/);
  assert.match(responsiveCss, /overflow-wrap:anywhere/);
  assert.match(responsiveCss, /input:not\(\[type="checkbox"\]\):not\(\[type="radio"\]\)/);
  assert.doesNotMatch(responsiveCss, /height:\s*min\(78vh/);
  assert.match(responsiveCss, /Existing 9:16 mobile hero sizing/);
  assert.doesNotMatch(responsiveCss, /footer-grid\\)\\{grid-template-columns/);
  assert.doesNotMatch(responsiveCss, /category-grid\\)\\{grid-template-columns/);
});

test('admin dashboard keeps panels fluid and data tables locally scrollable', () => {
  assert.match(admin, /#dashboard \.wrap\{width:calc\(100% - 24px\)\}/);
  assert.match(admin, /#dashboard \.table\{min-width:640px\}/);
  assert.match(admin, /\.stats\{display:grid;grid-template-columns:repeat\(4,1fr\)/);
  assert.match(admin, /#dashboard :is\(\.stats,\.grid2,\.product-form,\.order-grid,\.delivery-form\)>\*\{\s*min-width:0;\s*\}/);
  assert.doesNotMatch(admin, /#dashboard :is\(\.stats,\.grid2,\.product-form,\.order-grid,\.delivery-form\)\{\s*grid-template-columns:repeat\(2/);
  assert.match(admin, /overscroll-behavior-x:contain/);
  assert.match(admin, /@media\(max-width:359px\)/);
});

test('both customer and admin pages retain a device-width viewport', () => {
  assert.match(storefront, /name="viewport"[^>]*width=device-width/);
  assert.match(admin, /name="viewport"[^>]*width=device-width/);
});
