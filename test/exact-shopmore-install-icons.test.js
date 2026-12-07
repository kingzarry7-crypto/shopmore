'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const read=name=>fs.readFileSync(path.join(__dirname,'..',name),'utf8');

test('storefront install and shortcut metadata use the owner supplied ShopMore logo',()=>{
 const html=read('index.html');
 const manifest=JSON.parse(read('manifest.webmanifest'));
 assert.ok(html.includes('shopmore-exact-logo-192.png'));
 assert.ok(html.includes('apple-touch-icon'));
 assert.ok(manifest.icons.some(icon=>icon.src.includes('shopmore-exact-logo-192.png')&&icon.sizes==='192x192'));
 assert.ok(manifest.icons.some(icon=>icon.src.includes('shop-more-mark.svg')&&icon.type==='image/svg+xml'));
});

test('admin shortcut manifest is generated only at the configured private path',()=>{
 const html=read('admin.html');
 const server=read('server.js');
 assert.ok(html.includes('href="?manifest=1"'));
 assert.ok(html.includes('shopmore-exact-logo-192.png'));
 assert.ok(server.includes("parsed.searchParams.get('manifest') === '1'"));
 assert.ok(server.includes('start_url: ADMIN_PATH'));
 assert.ok(server.includes('application/manifest+json'));
});

test('service worker versions and precaches the exact storefront icon',()=>{
 const sw=read('service-worker.js');
 assert.ok(sw.includes('v33-exact-brand-icons'));
 assert.ok(sw.includes('shopmore-exact-logo-192.png'));
 assert.ok(sw.includes('shop-more-mark.svg'));
});
