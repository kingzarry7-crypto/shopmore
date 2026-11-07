const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const root = path.resolve(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const manifest = JSON.parse(fs.readFileSync(path.join(root, 'manifest.webmanifest'), 'utf8'));
const worker = fs.readFileSync(path.join(root, 'service-worker.js'), 'utf8');

test('ShopMore exposes Android-compatible standalone manifest icons', () => {
  assert.equal(manifest.name, 'ShopMore');
  assert.equal(manifest.short_name, 'ShopMore');
  assert.equal(manifest.display, 'standalone');
  assert.equal(manifest.start_url, '/');
  assert.ok(manifest.icons.some(icon => icon.src === '/assets/shop-more-icon-192.png' && icon.sizes === '192x192' && icon.type === 'image/png'));
  assert.ok(manifest.icons.some(icon => icon.src === '/assets/shop-more-icon-512.png' && icon.sizes === '512x512' && icon.type === 'image/png'));
  assert.match(html, /rel="apple-touch-icon" sizes="192x192" href="\/assets\/shop-more-icon-192\.png/);
  assert.equal(manifest.theme_color, '#050505');
  assert.equal(manifest.background_color, '#050505');
  assert.match(html, /rel="manifest" href="\/manifest\.webmanifest"/);
  assert.match(html, /rel="icon" href="\/assets\/shop-more-app-icon-v2\.svg"/);
});

test('ShopMore offers a visible Android install path and native browser prompt', () => {
  assert.match(html, /beforeinstallprompt/);
  assert.match(html, /Install ShopMore/);
  assert.match(html, /Add ShopMore to Home Screen/);
  assert.match(html, /appinstalled/);
  assert.match(html, /Install app/);
  assert.match(html, /navigator\.serviceWorker\.register\("\/service-worker\.js"/);
  assert.match(html, /updateViaCache:"none"/);
});

test('service worker caches install assets and never caches API requests', () => {
  assert.match(worker, /\/manifest\.webmanifest/);
  assert.match(worker, /shop-more-icon-192\.png/);
  assert.match(worker, /shopmore-pwa-v11-android-icons-192-512/);
  assert.match(worker, /request\.method !== "GET"/);
  assert.match(worker, /url\.pathname\.startsWith\("\/api\/"\)/);
  assert.match(worker, /caches\.match\("\/"\)/);
  assert.match(worker, /Network-first: never let a stale cached stylesheet or script override a release/);
  assert.match(worker, /SHOPMORE_ACTIVATE_UPDATE/);
});

test('Cloudflare output includes the manifest, service worker and Android icons', () => {
  execFileSync(process.execPath, [path.join(root, 'scripts/build-cloudflare.js')], { cwd: root });
  const output = path.join(root, 'dist');
  for (const file of ['manifest.webmanifest', 'service-worker.js', 'assets/shop-more-app-icon-v2.svg', 'assets/shop-more-icon-192.png', 'assets/shop-more-icon-512.png']) {
    assert.ok(fs.existsSync(path.join(output, file)), 'missing Cloudflare PWA output: ' + file);
  }
  const newIcon = fs.readFileSync(path.join(output, 'assets/shop-more-app-icon-v2.svg'), 'utf8');
  assert.match(newIcon, /Silver SM shopping emblem/);
  assert.match(newIcon, /fill="#050505"/);
  const icon192 = fs.readFileSync(path.join(output, 'assets/shop-more-icon-192.png'));
  const icon512 = fs.readFileSync(path.join(output, 'assets/shop-more-icon-512.png'));
  const pngSignature = Buffer.from([137,80,78,71,13,10,26,10]);
  assert.deepEqual(icon192.subarray(0,8), pngSignature);
  assert.deepEqual(icon512.subarray(0,8), pngSignature);
});
