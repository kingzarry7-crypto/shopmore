const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const html = fs.readFileSync(path.resolve(__dirname, '..', 'index.html'), 'utf8');

test('homepage hero has no pale border or outline while retaining its responsive sizing', () => {
  const marker = '<style id="shopmore-hero-remove-white-edge-v1">';
  const start = html.indexOf(marker);
  assert.ok(start >= 0, 'final hero edge cleanup stylesheet should exist');
  const end = html.indexOf('</style>', start);
  assert.ok(end > start, 'hero edge cleanup stylesheet should be closed');
  const fix = html.slice(start, end);
  assert.match(fix, /\.hero-slider,[\\s\\S]*?\.hero-slide\\s*\\{[\\s\\S]*?border:0!important/);
  assert.match(fix, /outline:0!important/);
  assert.doesNotMatch(fix, /min-height|height:|aspect-ratio|background-position/);
});
