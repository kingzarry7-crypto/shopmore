'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const root=path.join(__dirname,'..');
const read=name=>fs.readFileSync(path.join(root,name),'utf8');

test('seller dashboard routes every tool to seller-owned workspace pages',()=>{
 const html=read('seller-dashboard.html');
 assert.match(html,/href="\/seller-messages\.html"/);
 assert.match(html,/href="\/seller-settings\.html"/);
 assert.match(html,/href="\/supplier-listings\.html\?add=1"/);
 assert.doesNotMatch(html,/<a class="card quick" href="\/account"/);
 assert.match(html,/id="subscription"/);
});

test('seller products and orders restore persisted sessions and do not mislabel API errors as sign-in failures',()=>{
 for(const file of ['supplier-listings.html','supplier-orders.html']){
  const html=read(file);
  assert.match(html,/restoreSellerSession\(config\)/);
  assert.match(html,/client\.auth\.setSession/);
  assert.match(html,/if\(!session\).*auth-panel/s);
 }
 const products=read('supplier-listings.html');
 const orders=read('supplier-orders.html');
 assert.match(products,/else\{hide\('auth-panel'\);show\('workspace'\)\}/);
 assert.match(orders,/else\{\$\('workspace'\)\.classList\.remove\('hidden'\)/);
});

test('seller messages are isolated through the authenticated messages API',()=>{
 const html=read('seller-messages.html');
 assert.match(html,/\/api\/messages/);
 assert.match(html,/Authorization:'Bearer '\+session\.access_token/);
 assert.match(html,/Mark all as read/);
 assert.match(html,/\/seller-settings\.html/);
});

test('seller account settings load the signed-in seller and supplier subscription',()=>{
 const html=read('seller-settings.html');
 assert.match(html,/\/api\/supplier\/application/);
 assert.match(html,/\/api\/supplier\/subscription/);
 assert.match(html,/Manage account/);
 assert.match(html,/Subscription settings/);
});

test('approved sellers can view subscription settings without being redirected back to the dashboard',()=>{
 const html=read('supplier-application.html');
 assert.match(html,/get\('manage'\)!=='1'/);
});

test('server exposes the dedicated seller workspace pages',()=>{
 const server=read('server.js');
 assert.match(server,/'seller-messages\.html'/);
 assert.match(server,/'seller-settings\.html'/);
});
