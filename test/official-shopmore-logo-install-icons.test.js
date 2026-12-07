'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');

test('PWA install icons are generated from the exact uploaded ShopMore logo', () => {
  const manifest = JSON.parse(read('manifest.webmanifest'));
  const icons = manifest.icons.map(icon => icon.src);
  assert.ok(icons.includes('/assets/shop-more-icon-192.png'));
  assert.ok(icons.includes('/assets/shop-more-icon-512.png'));
  assert.ok(icons.includes('/assets/shop-more-icon-maskable-512.png'));
  const mark = read('assets/shop-more-mark.svg');
  assert.match(mark, /shop-more-icon-512\.png/);
  assert.doesNotMatch(mark, /<text\b|linearGradient/);
  const build = read('scripts/build-cloudflare.js');
  assert.match(build, /assets', 'shop-more-icon-192\.png/);
  assert.doesNotMatch(build, /sharp|shop-more-logo-source\.jpg/);
  assert.match(build, /shop-more-icon-maskable-512\.png/);
});

test('storefront and private admin browser shortcuts use the exact generated ShopMore icons', () => {
  const storefront = read('index.html');
  const admin = read('admin.html');
  assert.match(storefront, /rel="icon" href="\/assets\/shop-more-icon-192\.png/);
  assert.match(storefront, /rel="apple-touch-icon" sizes="512x512" href="\/assets\/shop-more-icon-512\.png/);
  assert.match(admin, /rel="icon" href="\/assets\/shop-more-icon-192\.png/);
  assert.match(admin, /rel="apple-touch-icon" sizes="512x512" href="\/assets\/shop-more-icon-512\.png/);
  assert.doesNotMatch(admin, /rel="manifest"/);
});

test('Android launcher icons are regenerated after Capacitor creates and syncs its project', () => {
  const pkg = JSON.parse(read('package.json'));
  assert.match(pkg.scripts['android:prepare'], /cap add android.*cap sync android.*build:cloudflare/);
  assert.match(pkg.scripts['android:build:debug'], /cap sync android.*build:cloudflare.*assembleDebug/);
  const build = read('scripts/build-cloudflare.js');
  assert.match(build, /mipmap-nodpi/);
  assert.match(build, /mipmap-anydpi-v26/);
  assert.match(build, /ic_launcher_round\.png/);
  assert.match(build, /ic_launcher_foreground\.png/);
});

test('service worker refreshes the icon cache for the new official logo release', () => {
  const sw = read('service-worker.js');
  assert.match(sw, /shopmore-pwa-v34-official-logo-png/);
  assert.match(sw, /shop-more-icon-maskable-512\.png/);
  assert.doesNotMatch(sw, /shop-more-logo-source\.jpg/);
});
