const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const html = fs.readFileSync(path.join(__dirname, '..', 'admin.html'), 'utf8');

test('editing legacy products does not block save on unset optional delivery and description fields', () => {
  assert.match(html, /shippingOriginField\.required=Boolean\(p\.shipping_origin\)/);
  assert.match(html, /descriptionField\.required=Boolean\(String\(p\.description\|\|''\)\.trim\(\)\)/);
});

test('clearing product edit restores required fields for new products', () => {
  assert.match(html, /\$\('#product-form \[name=shipping_origin\]'\)\.required=true/);
  assert.match(html, /\$\('#product-form \[name=description\]'\)\.required=true/);
});
