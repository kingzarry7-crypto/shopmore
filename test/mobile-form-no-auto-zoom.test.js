'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');

test('mobile newsletter and contact forms prevent iOS focus auto-zoom', () => {
  const start = html.indexOf('<style id="shopmore-mobile-form-no-auto-zoom-v1">');
  assert.notEqual(start, -1, 'mobile form zoom fix is present');
  const end = html.indexOf('</style>', start);
  assert.ok(end > start, 'mobile form zoom fix style block is complete');
  const css = html.slice(start, end);
  assert.match(css, /@media\s*\(max-width:\s*800px\)/);
  for (const selector of [
    '#app .newsletter-form input',
    '#app .contact-form input',
    '#app .contact-form textarea',
    '#app .contact-form select'
  ]) assert.ok(css.includes(selector), selector + ' is covered');
  assert.match(css, /font-size:\s*16px\s*!important/);
  assert.match(css, /touch-action:\s*manipulation/);
});
