const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const manifest = JSON.parse(fs.readFileSync(path.join(root, 'manifest.webmanifest'), 'utf8'));
const worker = fs.readFileSync(path.join(root, 'service-worker.js'), 'utf8');

test('ShopMore exposes a valid standalone install manifest and app icon', () => {
  assert.equal(manifest.name, 'ShopMore');
  assert.equal(manifest.short_name, 'ShopMore');
  assert.equal(manifest.display, 'standalone');
  assert.equal(manifest.start_url, '/');
  assert.ok(manifest.icons.some(icon => icon.src === '/assets/shop-more-mark.svg' && icon.sizes === 'any'));
  assert.match(html, /rel="manifest" href="\/manifest\.webmanifest"/);
});

test('ShopMore install shortcut handles supported browsers and iOS instructions', () => {
  assert.match(html, /beforeinstallprompt/);
  assert.match(html, /Add ShopMore to Home Screen/);
  assert.match(html, /appinstalled/);
  assert.match(html, /navigator\.serviceWorker\.register\("\/service-worker\.js"\)/);
});

test('offline worker caches the app shell but never caches API requests', () => {
  assert.match(worker, /\/manifest\.webmanifest/);
  assert.match(worker, /request\.method !== "GET"/);
  assert.match(worker, /url\.pathname\.startsWith\("\/api\/"\)/);
  assert.match(worker, /caches\.match\("\/"\)/);
});
