'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const read=name=>fs.readFileSync(path.join(__dirname,'..',name),'utf8');
test('storefront install and shortcut metadata use the owner supplied ShopMore logo',()=>{
 const html=read('index.html'); const manifest=JSON.parse(read('manifest.webmanifest'));
 assert.match(html,/shopmore-exact-logo-192\.png/); assert.match(html,/apple-touch-icon/);
 assert.ok(manifest.icons.some(icon=>icon.src.includes('shopmore-exact-logo-192.png')&&icon.sizes==='192x192'));
 assert.ok(manifest.icons.some(icon=>icon.src.includes('shop-more-mark.svg')&&icon.type==='image/svg+xml'));
});
test('admin shortcut manifest is generated only at the configured private path',()=>{
 const html=read('admin.html'); const server=read('server.js');
 assert.match(html,/rel="manifest" href="\\?manifest=1"/);
 assert.match(html,/shopmore-exact-logo-192\\.png/);
 assert.match(server,/parsed\\.searchParams\\.get\\('manifest'\\) === '1'/);
 assert.match(server,/start_url: ADMIN_PATH/);
 assert.match(server,/application\\/manifest\\+json/);
});
test('service worker versions and precaches the exact icon',()=>{
 const sw=read('service-worker.js'); assert.match(sw,/v33-exact-brand-icons/); assert.match(sw,/shopmore-exact-logo-192\.png/); assert.match(sw,/admin\.webmanifest/);
});
