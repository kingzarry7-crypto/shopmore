'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');

test('product details WhatsApp order action uses the official green mark on white with readable black text', () => {
  const start = html.indexOf('data-whatsapp-order="');
  assert.notEqual(start, -1, 'product details must render the WhatsApp order action');
  const button = html.slice(html.lastIndexOf('<button', start), html.indexOf('</button>', start) + 9);
  assert.match(button, /class="[^"]*shopmore-whatsapp-order-button/);
  assert.match(button, /shopmore-whatsapp-icon/);
  assert.match(button, /fill="#25D366"/);
  assert.match(button, /fill="#fff"/);
  assert.match(button, /Order on WhatsApp/);
  assert.match(html, /#app\s+#view\s+\.shopmore-product-actions\s+\.shopmore-whatsapp-order-button[\s\S]*?background(?:-color)?:\s*#fff/i);
  assert.match(html, /#app\s+#view\s+\.shopmore-product-actions\s+\.shopmore-whatsapp-order-button[\s\S]*?color:\s*#111/i);
});
