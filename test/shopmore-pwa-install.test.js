const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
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
  assert.ok(manifest.icons.some(icon => icon.src.includes('/assets/shop-more-icon-192.png') && icon.sizes === '192x192' && icon.type === 'image/png'));
  assert.ok(html.includes('rel="apple-touch-icon"') && html.includes('/assets/shop-more-icon-192.png'));
  assert.ok(html.includes('rel="icon" href="/assets/shop-more-icon-192.png'));
  assert.equal(manifest.theme_color, '#ffffff');
  assert.equal(manifest.background_color, '#ffffff');
  assert.match(html, /rel="manifest" href="\/manifest\.webmanifest"/);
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
  assert.ok(worker.includes('/assets/shopmore-owner-logo.png'));
  const cacheName = worker.match(/const CACHE_NAME = "([^"]+)"/);
  assert.ok(cacheName, "service worker declares a cache name");
  assert.match(cacheName[1], /^shopmore-pwa-v\d+-[a-z0-9-]+$/);
  assert.match(worker, /shopmore-owner-logo\.png/);
  assert.match(worker, /request\.method !== "GET"/);
  assert.match(worker, /url\.pathname\.startsWith\("\/api\/"\)/);
  assert.match(worker, /caches\.match\("\/"\)/);
  assert.match(worker, /Network-first: never let a stale cached stylesheet or script override a release/);
  assert.match(worker, /SHOPMORE_ACTIVATE_UPDATE/);
});

test('Cloudflare output includes the manifest, service worker and Android icons', () => {
  const output = fs.mkdtempSync(path.join(os.tmpdir(), 'shopmore-pwa-build-'));
  try {
    execFileSync(process.execPath, [path.join(root, 'scripts/build-cloudflare.js')], {
      cwd: root,
      env: { ...process.env, CLOUDFLARE_OUTPUT_DIR: output }
    });
    for (const file of ['manifest.webmanifest', 'service-worker.js', 'assets/shopmore-owner-logo.png', 'assets/shop-more-icon-192.png', 'assets/shop-more-icon-512.png']) {
      assert.ok(fs.existsSync(path.join(output, file)), 'missing Cloudflare PWA output: ' + file);
    }
    const newIcon = fs.readFileSync(path.join(output, 'assets/shopmore-owner-logo.png'));
    assert.deepEqual(newIcon.subarray(0, 8), Buffer.from([137,80,78,71,13,10,26,10]));
    assert.ok(newIcon.length > 5000);
    const icon192 = fs.readFileSync(path.join(output, 'assets/shop-more-icon-192.png'));
    const icon512 = fs.readFileSync(path.join(output, 'assets/shop-more-icon-512.png'));
    const pngSignature = Buffer.from([137,80,78,71,13,10,26,10]);
    assert.deepEqual(icon192.subarray(0,8), pngSignature);
    assert.deepEqual(icon512.subarray(0,8), pngSignature);
  } finally {
    fs.rmSync(output, { recursive: true, force: true });
  }
});

test('admins can enable push alerts and new customer orders notify configured admins', () => {
  const admin = fs.readFileSync(path.join(root, 'admin.html'), 'utf8');
  const orders = fs.readFileSync(path.join(root, 'api/orders.js'), 'utf8');
  assert.ok(admin.includes('id="enable-order-alerts"'));
  assert.ok(admin.includes('Notification.requestPermission()'));
  assert.ok(admin.includes('pushManager.subscribe'));
  assert.ok(admin.includes("api('/api/push-subscriptions'"));
  assert.ok(orders.includes("const { notifyUsers } = require('./_push')"));
  assert.ok(orders.includes('const emails = adminEmails()'));
  assert.ok(orders.includes('shopmore-new-order-'));
  assert.ok(orders.includes('Order was placed but admin push notification failed'));
});

test('Android native launcher icon generation uses the exact supplied ShopMore logo', () => {
  const packageJson = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  const generator = fs.readFileSync(path.join(root, 'scripts/generate-android-icons.js'), 'utf8');
  assert.ok(packageJson.scripts['android:prepare'].includes('generate-android-icons.js'));
  assert.ok(packageJson.scripts['android:build:debug'].includes('generate-android-icons.js'));
  assert.ok(generator.includes('shopmore-owner-logo.png') && generator.includes('ic_launcher_foreground.png') && generator.includes('mipmap-anydpi-v26') && generator.includes('ic_launcher_round.xml'));
  assert.ok(generator.includes('shopmore-owner-logo.png') && generator.includes('ic_launcher_foreground.png') && generator.includes('mipmap-anydpi-v26') && generator.includes('ic_launcher_round.xml'));
  assert.ok(generator.includes('shopmore-owner-logo.png') && generator.includes('ic_launcher_foreground.png') && generator.includes('mipmap-anydpi-v26') && generator.includes('ic_launcher_round.xml'));
  assert.ok(generator.includes('shopmore-owner-logo.png') && generator.includes('ic_launcher_foreground.png') && generator.includes('mipmap-anydpi-v26') && generator.includes('ic_launcher_round.xml'));
});


test('Android build installs native hardware-back bridge and storefront route handler', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  const patcher = fs.readFileSync(path.join(root, 'scripts/patch-android-back-navigation.js'), 'utf8');
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  assert.ok(pkg.scripts['android:prepare'].includes('patch-android-back-navigation.js'));
  assert.ok(pkg.scripts['android:build:debug'].includes('patch-android-back-navigation.js'));
  assert.ok(patcher.includes('extends\\\\s+BridgeActivity'));
  assert.ok(patcher.includes('ShopMore Android hardware back navigation'));
  assert.ok(html.includes('window.__shopMoreHandleAndroidBack=function()'));
  assert.ok(html.includes('if(state.shopMoreRoute){history.back();return true;}'));
});
