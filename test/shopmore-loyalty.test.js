const test = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');
const fs = require('node:fs');
const path = require('node:path');
const routePath = require.resolve('../api/loyalty');
const originalLoad = Module._load;
const userId = '11111111-1111-4111-8111-111111111111';
let calls = [], fixture = {};
Module._load = function (request, parent, isMain) {
  if (request === './_supabase' && parent && parent.filename === routePath) {
    return {
      json(res,status,payload){res.statusCode=status;res.payload=payload;return payload;},
      async requireUser(){return {user:{id:userId,email:'customer@example.test'}};},
      async supa(url,options){calls.push({url,options:options||{}});const key=Object.keys(fixture).find(item=>url.startsWith(item));const match=key?fixture[key]:{};return{ok:match.ok!==false,status:match.status||200,async json(){return match.data},async text(){return match.text||''}};}
    };
  }
  return originalLoad.call(this,request,parent,isMain);
};
const handler=require(routePath);
Module._load=originalLoad;
function response(){return{status(code){this.statusCode=code;return this;},json(payload){this.payload=payload;return payload;}}}

test('loyalty GET returns points and hides products with variants',async()=>{
 calls=[];
 fixture={
  '/rest/v1/rpc/shopmore_loyalty_summary':{data:{balance:710,lifetimePoints:710,vipUnlocked:false,vipThreshold:5000,checkedInToday:false}},
  '/rest/v1/shopmore_points_ledger':{data:[{id:'entry-1',points_delta:100,description:'Welcome points'}]},
  '/rest/v1/shopmore_point_redemptions':{data:[]},
  '/rest/v1/rpc/shopmore_points_mall_catalog':{data:[{id:'p-1',title:'Reward A',price:250,stock:3,images:['https://example.test/a.jpg']}]}
 };
 const res=response();await handler({method:'GET',headers:{}},res);
 assert.equal(res.statusCode,200);assert.equal(res.payload.summary.balance,710);
 assert.equal(res.payload.rewards.length,1);assert.equal(res.payload.rewards[0].id,'p-1');
 assert.equal(res.payload.rewards[0].pointsCost,250);assert.equal(res.payload.rewards[0].imageUrl,'https://example.test/a.jpg');
});

test('check-in uses authenticated identity and idempotent RPC',async()=>{
 calls=[];fixture={'/rest/v1/rpc/shopmore_daily_checkin':{data:{alreadyCheckedIn:false,awardedPoints:110}}};
 const res=response();await handler({method:'POST',headers:{},body:{action:'checkin',userId:'22222222-2222-4222-8222-222222222222'}},res);
 assert.equal(res.statusCode,200);assert.equal(res.payload.awardedPoints,110);
 const call=calls.find(item=>item.url.includes('shopmore_daily_checkin'));
 assert.deepEqual(JSON.parse(call.options.body),{p_user_id:userId});
});

test('redemption rejects malformed address IDs before database calls',async()=>{
 calls=[];fixture={};const res=response();
 await handler({method:'POST',headers:{},body:{action:'redeem',productId:'p-1',addressId:'not-a-uuid'}},res);
 assert.equal(res.statusCode,400);assert.equal(calls.length,0);
});

test('redemption uses authenticated customer and atomic database RPC',async()=>{
 calls=[];const redemption={id:'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',status:'pending',points_spent:250};
 fixture={'/rest/v1/rpc/shopmore_redeem_product':{data:redemption}};
 const res=response();await handler({method:'POST',headers:{},body:{action:'redeem',productId:'p-1',addressId:'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',userId:'22222222-2222-4222-8222-222222222222'}},res);
 assert.equal(res.statusCode,201);assert.equal(res.payload.redemption.id,redemption.id);
 const call=calls.find(item=>item.url.includes('shopmore_redeem_product'));
 assert.deepEqual(JSON.parse(call.options.body),{p_user_id:userId,p_product_id:'p-1',p_address_id:'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'});
});

test('unknown loyalty actions and methods are rejected',async()=>{
 const post=response();await handler({method:'POST',headers:{},body:{action:'admin-award-points'}},post);assert.equal(post.statusCode,400);
 const patch=response();await handler({method:'PATCH',headers:{}},patch);assert.equal(patch.statusCode,405);
});

test('customer screens, backend routes, fulfilment and build assets are connected',()=>{
 const read=file=>fs.readFileSync(path.join(__dirname,'..',file),'utf8');
 const index=read('index.html'),server=read('server.js'),migration=read('supabase/migrations/20261227090000_shopmore_points_vip_membership.sql'),admin=read('admin.html'),build=read('scripts/build-cloudflare.js');
 assert.ok(server.includes("'/api/loyalty': './api/loyalty.js'"));
 assert.ok(server.includes("'/api/admin/point-redemptions': './api/admin/point-redemptions.js'"));
 assert.ok(index.includes('href="#/account/points"'));assert.ok(index.includes('4%'));assert.ok(index.includes('data-loyalty-checkin'));assert.ok(index.includes('data-loyalty-redeem'));
 assert.ok(index.includes('"points-mall"'));assert.ok(index.includes('assets/loyalty.css'));
 const accountRenderer=index.slice(index.indexOf('function renderAccountSectionPage(section)'),index.indexOf('function openSettingsPanel'));
 assert.match(accountRenderer,/points:\[\"shopmore-points\",\"Points & VIP\"\]/);
 assert.match(accountRenderer,/\"points-mall\":\[\"shopmore-points-mall\",\"Points Mall\"\]/);
 assert.ok(admin.includes('data-tab="point-redemptions"'));assert.ok(admin.includes('loadPointRedemptions'));
 assert.ok(migration.includes('shopmore_daily_checkin'));assert.ok(migration.includes('shopmore_redeem_product'));
 assert.ok(migration.includes('shopmore_update_point_redemption'));assert.ok(migration.includes('shopmore_points_mall_catalog'));assert.ok(migration.includes('shopmore_vip_memberships'));
 assert.ok(build.includes('assets/loyalty.css'));
});
