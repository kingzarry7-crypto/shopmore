const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const storefront = fs.readFileSync(path.join(__dirname, '../index.html'), 'utf8');

test('viewport restoration preserves the exact prior scroll position instead of matching duplicate tap selectors', () => {
  const start = storefront.indexOf('function restoreShopMoreViewport(');
  const end = storefront.indexOf('function bindFooterNavVisibility()', start);
  assert.notEqual(start, -1);
  assert.notEqual(end, -1);
  const restore = storefront.slice(start, end);
  assert.match(restore, /var restoreY=tap&&Number\.isFinite\(tap\.scrollY\)\?tap\.scrollY:previousY/);\n  assert.match(restore, /window\.scrollTo\(\{top:Math\.max\(0,restoreY\),left:0,behavior:"auto"\}\)/);\n  assert.match(restore, /shopMoreLastTap\.scrollY/);
  assert.doesNotMatch(restore, /getBoundingClientRect|querySelectorAll|tap\.key|tap\.href/);
  assert.match(restore, /requestAnimationFrame\(function\(\)\{requestAnimationFrame\(/);
});

test('opening and closing inbox messages does not trigger forced smooth scrolling', () => {
  assert.doesNotMatch(storefront, /detail\.scrollIntoView\(\{behavior:"smooth"/);
  assert.doesNotMatch(storefront, /list\.scrollIntoView\(\{behavior:"smooth"/);
});
