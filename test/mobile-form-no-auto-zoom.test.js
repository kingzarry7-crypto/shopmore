import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');

test('mobile newsletter and contact forms prevent iOS focus auto-zoom', () => {
  const start = html.indexOf('<style id="shopmore-mobile-form-no-auto-zoom-v1">');
  assert.notEqual(start, -1, 'mobile form zoom fix is present');
  const end = html.indexOf('</style>', start);
  assert.ok(end > start, 'mobile form zoom fix style block is complete');
  const css = html.slice(start, end);
  assert.ok(css.includes('@media (max-width: 800px)'), 'mobile breakpoint is present');
  for (const selector of [
    '#app .newsletter-form input',
    '#app .contact-form input',
    '#app .contact-form textarea',
    '#app .contact-form select'
  ]) assert.ok(css.includes(selector), selector + ' is covered');
  assert.ok(css.includes('font-size: 16px !important'), 'controls use the 16px anti-zoom threshold');
  assert.ok(css.includes('touch-action: manipulation'), 'buttons use touch manipulation');
});
