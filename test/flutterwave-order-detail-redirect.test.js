'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');

test('successful Flutterwave customer payment opens the exact order detail page', () => {
  assert.match(html, /result\.type==='customer_order'&&result\.orderId/);
  assert.match(html, /navigateHash\("#\/order\/"\+encodeURIComponent\(result\.orderId\)\)/);
  assert.match(html, /if\(parts\[0\]==="order"\)return\{route:"order-detail",orderId:parts\[1\]\|\|""\}/);
  assert.match(html, /function orderDetails\(\)/);
  assert.match(html, /orders\.find\(function\(item\)\{return String\(item\.id\)===id;\}\)/);
  assert.doesNotMatch(html, /if\(result\.type==='customer_order'\)\{cart=\[\];save\(\);navigateHash\("#\/orders"\)\}/);
});
