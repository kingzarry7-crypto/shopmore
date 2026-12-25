const test=require('node:test');
const assert=require('node:assert/strict');
const crypto=require('node:crypto');
const Module=require('node:module');
const routePath=require.resolve('../api/unsubscribe');
const originalLoad=Module._load;
let updates=0,updatedBody=null,newsletterDeletes=0;
Module._load=function(request,parent,isMain){
 if(request==='./_supabase'&&parent&&parent.filename===routePath){
  return {SERVICE_KEY:'unsubscribe-test-secret',async supa(path,options){if(path.startsWith('/rest/v1/profiles?email=eq.')){assert.equal(options.method,'PATCH');updates++;updatedBody=JSON.parse(options.body);return {ok:true}}if(path.startsWith('/rest/v1/newsletter_subscribers?email=eq.')){assert.equal(options.method,'DELETE');newsletterDeletes++;return {ok:true}}throw new Error('Unexpected Supabase request: '+path)}};
 }
 return originalLoad.call(this,request,parent,isMain);
};
const handler=require(routePath);Module._load=originalLoad;
function token(email,exp=Date.now()+60000){const payload=Buffer.from(JSON.stringify({email,exp})).toString('base64url');const sig=crypto.createHmac('sha256','unsubscribe-test-secret').update(payload).digest('base64url');return payload+'.'+sig}
function response(){return {headers:{},status(code){this.statusCode=code;return this},setHeader(k,v){this.headers[k]=v;return this},end(body){this.body=body;return this}}}
test('valid unsubscribe POST disables marketing opt-in for the signed address',async()=>{
 updates=0;newsletterDeletes=0;const res=response();await handler({method:'POST',query:{token:token('customer@example.com')}},res);
 assert.equal(res.statusCode,200);assert.equal(updates,1);assert.equal(newsletterDeletes,1);assert.deepEqual(updatedBody,{marketing_opt_in:false});assert.match(res.body,/You are unsubscribed/);
});
test('unsubscribe GET requires an explicit confirmation action',async()=>{
 updates=0;newsletterDeletes=0;const res=response();await handler({method:'GET',query:{token:token('customer@example.com')}},res);
 assert.equal(res.statusCode,200);assert.equal(updates,0);assert.equal(newsletterDeletes,0);assert.match(res.body,/Confirm below/);assert.match(res.body,/method="post"/);
});
test('invalid or expired unsubscribe tokens never change customer preferences',async()=>{
 updates=0;newsletterDeletes=0;const res=response();await handler({method:'POST',query:{token:token('customer@example.com',Date.now()-1)}},res);
 assert.equal(res.statusCode,400);assert.equal(updates,0);assert.equal(newsletterDeletes,0);
});
