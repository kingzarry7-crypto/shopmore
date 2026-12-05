const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const html = fs.readFileSync(path.resolve(__dirname, '..', 'index.html'), 'utf8');

test('homepage trust strip uses clear, consistent SVG benefit icons', () => {
  const start = html.indexOf('<section class="lux-trust container"');
  const end = html.indexOf('</section>', start);
  assert.ok(start >= 0 && end > start, 'homepage trust strip should exist');
  const trust = html.slice(start, end);
  assert.equal((trust.match(/class="lux-trust-icon/g) || []).length, 4);
  assert.match(trust, /<svg class="lux-trust-icon"[^>]*>[\s\S]*?<path d="M3 7h11v11H3z/);
  assert.match(trust, /class="lux-trust-icon lux-trust-icon-secure"/);
  assert.match(trust, /<strong>Secure payment<\/strong>/);
  assert.match(trust, /<strong>Easy sign-in<\/strong>/);
  assert.match(trust, /<strong>Order updates<\/strong>/);
  assert.match(trust, /aria-hidden="true" focusable="false"/);
});

test('secure payment icon is thicker and green, with consistent icon sizing', () => {
  assert.match(html, /\.lux-trust-icon\{[^}]*width:28px[^}]*stroke:#0F8A63[^}]*stroke-width:2\.35/s);
  assert.match(html, /\.lux-trust-icon-secure\{stroke:#16A34A;stroke-width:3\.1\}/);
});
