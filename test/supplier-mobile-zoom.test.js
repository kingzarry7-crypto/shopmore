'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

test('supplier product form controls stay at 16px on mobile to prevent focus zoom', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'supplier-listings.html'), 'utf8');
  assert.match(html, /@media\s*\(max-width:\s*640px\)\s*\{\s*input,textarea,select\s*\{\s*font-size:\s*16px\s*\}\s*\}/);
  assert.match(html, /<input id="title"[^>]*placeholder="e\.g\. Wholesale cotton bedsheets"/);
});
