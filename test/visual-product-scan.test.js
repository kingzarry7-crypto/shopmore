const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');

test('visual scanner is wired into the storefront search header', () => {
  const html = read('index.html');
  assert.match(html, /id="shopmore-visual-scan"/);
  assert.match(html, /visual-product-scan\.css/);
  assert.match(html, /visual-product-scan\.js/);
});

test('scanner supports camera capture and multiple gallery images', () => {
  const js = read('assets/visual-product-scan.js');
  assert.match(js, /capture="environment"/);
  assert.match(js, /id="smvs-gallery-input"[^>]*multiple/);
  assert.match(js, /MAX_FILES = 4/);
  assert.match(js, /data-smvs-request/);
});

test('scanner calls visual matching and secure support attachment endpoints', () => {
  const js = read('assets/visual-product-scan.js');
  assert.match(js, /\/api\/visual-search/);
  assert.match(js, /\/api\/support\/attachment/);
  assert.match(js, /\/api\/support\/chat/);
  assert.match(js, /action: 'escalate'/);
});

test('backend registers the visual product search endpoint', () => {
  assert.match(read('server.js'), /'\/api\/visual-search': '\.\/api\/visual-search\.js'/);
  assert.match(read('api/visual-search.js'), /OPENAI_API_KEY/);
  assert.match(read('api/visual-search.js'), /active=eq\.true/);
});
