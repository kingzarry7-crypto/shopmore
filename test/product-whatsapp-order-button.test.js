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

  // The product action's base colours are deliberately inline so global
  // button styles cannot recolour it. Test the actual rendered button markup.
  const style = button.match(/style="([^"]+)"/);
  assert.ok(style, 'WhatsApp order button must define its own base styling');
  assert.match(style[1], /(?:^|;)\s*color:\s*#111(?:;|$)/i);
  assert.match(style[1], /(?:^|;)\s*background:\s*#fff(?:;|$)/i);

  // The scoped rule protects the label and white surface from theme overrides.
  assert.match(html, /#app #view \.shopmore-product-actions button\.shopmore-whatsapp-order-button\{[^}]*background:#fff!important[^}]*color:#111!important/i);
});
