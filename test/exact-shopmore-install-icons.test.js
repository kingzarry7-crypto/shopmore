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
test('admin has its own install shortcut using the same exact ShopMore logo',()=>{
 const html=read('admin.html'); const manifest=JSON.parse(read('admin.webmanifest'));
 assert.match(html,/rel="manifest" href="\/admin\.webmanifest"/); assert.match(html,/shopmore-exact-logo-192\.png/);
 assert.equal(manifest.start_url,'/admin.html'); assert.ok(manifest.icons.some(icon=>icon.src.includes('shopmore-exact-logo-192.png')));
});
test('service worker versions and precaches the exact icon',()=>{
 const sw=read('service-worker.js'); assert.match(sw,/v33-exact-brand-icons/); assert.match(sw,/shopmore-exact-logo-192\.png/); assert.match(sw,/admin\.webmanifest/);
});
