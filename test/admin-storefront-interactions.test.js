const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

test('admin repeated controls use querySelectorAll rather than querySelector', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'admin.html'), 'utf8');
  assert.match(html, /@media\(max-width:560px\)/);
  assert.match(html, /\.product-row\{grid-template-columns:42px minmax\(0,1fr\)/);
  assert.match(html, /const \$=s=>document\.querySelector\(s\),\$\$=s=>\[\.\.\.document\.querySelectorAll\(s\)\]/);
  assert.doesNotMatch(html, /\$\$\$\(/);
  assert.doesNotMatch(html, /(?<!\$)\$\(['"][^'"]+['"]\)\.forEach/);
  assert.match(html, /\$\$\('\.tab'\)\.forEach/);
  assert.match(html, /\$\$\('\[data-edit-product\]'\)\.forEach/);
  assert.match(html, /\$\$\('\[data-toggle-product\]'\)\.forEach/);
  assert.match(html, /\$\$\('\[data-inventory-form\]'\)\.forEach/);
});

test('storefront cart route and cart actions stay wired after rerenders', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  assert.match(html, /if\(parts\[0\]==="cart"\)return\{route:"cart"\}/);
  assert.match(html, /href="#\/cart"/);
  for (const action of ['[data-add]', '[data-detail-add]', '[data-remove]', 'data-qty-input']) assert.ok(html.includes(action));
  assert.match(html, /function add\(id,n(?:,source)?\)/);
  assert.match(html, /function cartPage\(\)/);
  assert.match(html, /window\.addEventListener\("hashchange",function\(\)\{closeModal\(\);render\(false\)\}\)/);
});