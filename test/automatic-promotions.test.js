const test=require('node:test');
const assert=require('node:assert/strict');
const Module=require('node:module');
const routePath=require.resolve('../api/admin/promotions');
const originalLoad=Module._load;
let calls=[],stored=null,redemptions=[];
Module._load=function(request,parent,isMain){
 if(request==='../_supabase'&&parent&&parent.filename===routePath)return{
  json(res,status,payload){res.statusCode=status;res.payload=payload;return payload;},
  async requireAdmin(){return{user:{id:'11111111-1111-4111-8111-111111111111'}};},
  async supa(path,options={}){calls.push({path,options});if(path==='/rest/v1/promotions'&&options.method==='POST'){stored=JSON.parse(options.body);return{ok:true,async json(){return[{id:'22222222-2222-4222-8222-222222222222',...stored}]}};}if(path.startsWith('/rest/v1/promotions?id=')&&options.method==='PATCH')return{ok:true,async json(){return[{id:'22222222-2222-4222-8222-222222222222',...JSON.parse(options.body)}]}};if(path.startsWith('/rest/v1/promotion_redemptions?'))return{ok:true,async json(){return redemptions}};if(path.startsWith('/rest/v1/promotions?id=')&&options.method==='DELETE')return{ok:true,async json(){return[{id:'22222222-2222-4222-8222-222222222222'}]}};throw new Error('Unexpected Supabase request: '+path);}
 };
 return originalLoad.call(this,request,parent,isMain);
};
const handler=require(routePath);Module._load=originalLoad;
async function call(method,body){calls=[];const req={method,body};const res={status(code){this.statusCode=code;return this;},json(payload){this.payload=payload;return payload;}};await handler(req,res);return{statusCode:res.statusCode,payload:res.payload,calls};}
test('promotion creation validates and persists scheduled category campaigns',async()=>{
 const result=await call('POST',{name:'Weekend sale',description:'Fashion savings',discountType:'percentage',discountValue:15,scope:'category',categories:['Fashion'],productIds:[],minimumSubtotal:5000,maximumDiscount:3000,maxRedemptions:100,perUserLimit:1,priority:10,startsAt:'2026-11-04T00:00:00.000Z',endsAt:'2026-11-06T00:00:00.000Z',active:true});
 assert.equal(result.statusCode,201);assert.equal(stored.name,'Weekend sale');assert.deepEqual(stored.categories,['Fashion']);assert.equal(stored.discount_value,15);assert.equal(stored.scope,'category');
});
test('promotion API rejects invalid percentage and empty category scope before writing',async()=>{
 const badPercent=await call('POST',{name:'Too much',discountType:'percentage',discountValue:150,scope:'all',minimumSubtotal:0,perUserLimit:1,priority:0,active:true});
 assert.equal(badPercent.statusCode,400);assert.match(badPercent.payload.error,/cannot exceed 100/i);assert.equal(badPercent.calls.length,0);
 const badScope=await call('POST',{name:'Missing category',discountType:'fixed',discountValue:500,scope:'category',categories:[],productIds:[],minimumSubtotal:0,perUserLimit:1,priority:0,active:true});
 assert.equal(badScope.statusCode,400);assert.match(badScope.payload.error,/at least one category/i);assert.equal(badScope.calls.length,0);
});
test('promotion pause updates only the selected campaign active flag',async()=>{
 const result=await call('PATCH',{id:'22222222-2222-4222-8222-222222222222',active:false});
 assert.equal(result.statusCode,200);assert.deepEqual(JSON.parse(result.calls[0].options.body).active,false);
});

test('promotion edits persist campaign fields including a changed end time',async()=>{
 const result=await call('PATCH',{id:'22222222-2222-4222-8222-222222222222',name:'Extended weekend',discountValue:20,endsAt:'2026-11-08T00:00:00.000Z'});
 assert.equal(result.statusCode,200);
 const write=result.calls.find(x=>x.options.method==='PATCH');
 assert.deepEqual(JSON.parse(write.options.body),{name:'Extended weekend',discount_value:20,ends_at:'2026-11-08T00:00:00.000Z',updated_at:JSON.parse(write.options.body).updated_at});
});
test('promotion deletion checks redemption history before deleting',async()=>{
 const result=await call('DELETE',{id:'22222222-2222-4222-8222-222222222222'});
 assert.equal(result.statusCode,200);
 assert.ok(result.calls.find(x=>x.path.startsWith('/rest/v1/promotion_redemptions?')));
 assert.ok(result.calls.find(x=>x.options.method==='DELETE'));
});

test('promotion deletion preserves campaigns that have redemption history',async()=>{
 redemptions=[{id:'33333333-3333-4333-8333-333333333333'}];
 const result=await call('DELETE',{id:'22222222-2222-4222-8222-222222222222'});
 assert.equal(result.statusCode,409);
 assert.match(result.payload.error,/already been redeemed/i);
 assert.equal(result.calls.some(x=>x.options.method==='DELETE'),false);
 redemptions=[];
});
