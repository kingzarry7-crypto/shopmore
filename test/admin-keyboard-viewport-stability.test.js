const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

test('mobile admin inputs avoid browser focus zoom without changing storefront viewport settings', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'admin.html'), 'utf8');
  assert.match(html, /shopmore-admin-keyboard-stability/);
  assert.match(html, /@media \(max-width: 900px\)[\s\S]*?input, textarea, select, \[contenteditable="true"\][\s\S]*?font-size: 16px !important/);
  assert.match(html, /scroll-margin-block: 96px/);
  assert.match(html, /<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">/);
  assert.doesNotMatch(html, /maximum-scale\s*=|user-scalable\s*=\s*no/i);
});
