'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const read=name=>fs.readFileSync(path.join(__dirname,'..',name),'utf8');

test('storefront install and shortcut metadata use the owner supplied ShopMore logo',()=>{
 const html=read('index.html');
 const manifest=JSON.parse(read('manifest.webmanifest'));
 assert.ok(html.includes('shopmore-owner-logo.png'));
 assert.ok(html.includes('apple-touch-icon'));
 assert.ok(manifest.icons.some(icon=>icon.src.includes('shop-more-icon-192.png')&&icon.type==='image/png'));
 assert.ok(manifest.icons.some(icon=>icon.src.includes('shop-more-icon-192.png')&&icon.type==='image/png'));
});

test('admin shortcut manifest is generated only at the configured private path',()=>{
 const html=read('admin.html');
 const server=read('server.js');
 assert.ok(html.includes('href="?manifest=1"'));
 assert.ok(html.includes('shopmore-owner-logo.png'));
 assert.ok(server.includes("parsed.searchParams.get('manifest') === '1'"));
 assert.ok(server.includes('start_url: ADMIN_PATH'));
 assert.ok(server.includes('application/manifest+json'));
});

test('service worker versions and precaches the exact storefront icon',()=>{
 const sw=read('service-worker.js');
 assert.match(sw, /shopmore-pwa-v\d+-view-all-products-shimmer/);
 assert.ok(sw.includes('shopmore-owner-logo.png'));
 assert.ok(sw.includes('shopmore-owner-logo.png'));
});
