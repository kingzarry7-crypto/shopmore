const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');

 test('ShopMore PWA exposes installable 192px and 512px PNG icons', () => {
  const manifest = JSON.parse(fs.readFileSync('manifest.webmanifest', 'utf8'));
  const icons = manifest.icons || [];
  for (const size of ['192x192', '512x512']) {
    assert.ok(icons.some(icon => icon.sizes === size && icon.type === 'image/png'), 'missing ' + size + ' PNG manifest icon');
    const icon = icons.find(item => item.sizes === size && item.type === 'image/png');
    assert.ok(fs.existsSync('.' + icon.src), 'manifest icon file does not exist: ' + icon.src);
  }
});

test('ShopMore install action remains discoverable when the browser does not fire beforeinstallprompt', () => {
  const html = fs.readFileSync('index.html', 'utf8');
  assert.match(html, /if\(!standalone\)[\s\S]*?show\(\)/);
  assert.match(html, /beforeinstallprompt/);
  assert.match(html, /Add to Home screen|Add to Home Screen/);
});

test('service worker precaches both PWA install icons', () => {
  const worker = fs.readFileSync('service-worker.js', 'utf8');
  assert.match(worker, /shopmore-icon-192\.png/);
  assert.match(worker, /shopmore-icon-512\.png/);
});
