const test = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');

const routePath = require.resolve('../api/admin/referrals');
const originalLoad = Module._load;
let allowed = true, requests = [], pushCalls = [];
const adminId = '11111111-1111-4111-8111-111111111111';
const referralId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const referrerId = '22222222-2222-4222-8222-222222222222';
Module._load = function(request,parent,isMain){
  if(request==='../_supabase'&&parent&&parent.filename===routePath)return{
    json(res,status,payload){res.statusCode=status;res.payload=payload;return payload;},
    async requireAdmin(req,res){return allowed?{user:{id:adminId}}:null;},
    async supa(path,options){
      requests.push({path,options});
      if(path.includes('/rest/v1/customer_referrals?'))return{ok:true,async json(){return[{id:referralId,referrer_id:referrerId,referred_user_id:'33333333-3333-4333-8333-333333333333',status:'awaiting_review',referral_code:'SMABC12345',created_at:'2026-12-02T09:00:00Z'}]}};
      if(path.includes('/rest/v1/profiles?'))return{ok:true,async json(){return[{id:referrerId,full_name:'Referrer',email:'referrer@example.com'},{id:'33333333-3333-4333-8333-333333333333',full_name:'John Doe',email:'john@example.com'}]}};
      if(path.includes('/rpc/admin_review_customer_referral'))return{ok:true,async json(){return{referral_id:referralId,status:'rewarded',reward_coupon_code:'FRIEND12345678',referred_coupon_code:'WELCOME12345678',referrer_id:referrerId,referred_user_id:'33333333-3333-4333-8333-333333333333',already_processed:false}}};
      if(path.includes('/rest/v1/messages'))return{ok:true,async text(){return''}};
      throw new Error('Unexpected request '+path);
    }
  };
  if(request==='../_push'&&parent&&parent.filename===routePath)return{async notifyUsers(ids,payload){pushCalls.push({ids,payload});return{sent:1}}};
  return originalLoad.call(this,request,parent,isMain);
};
const handler=require(routePath);
Module._load=originalLoad;
function response(){return{status(code){this.statusCode=code;return this;},json(payload){this.payload=payload;return payload;}}}

test('admin referral queue is protected and returns referral and referrer display details',async()=>{
  allowed=true;requests=[];
  const res=response();
  await handler({method:'GET',url:'https://shopmore.best/api/admin/referrals?status=awaiting_review',query:{status:'awaiting_review'}},res);
  assert.equal(res.statusCode,200);
  assert.equal(res.payload.referrals[0].referredUser.name,'John Doe');
  assert.equal(res.payload.referrals[0].referrer.name,'Referrer');
  assert.ok(requests.some(item=>item.path.includes('status=in.')));
});

test('admin referral approval calls the transactional RPC and notifies the referrer',async()=>{
  allowed=true;requests=[];pushCalls=[];
  const res=response();
  await handler({method:'POST',headers:{},body:{referralId,decision:'approve',reason:''}},res);
  assert.equal(res.statusCode,200);
  assert.equal(res.payload.result.status,'rewarded');
  assert.ok(requests.some(item=>item.path.includes('/rpc/admin_review_customer_referral')));
  const message=requests.find(item=>item.path.includes('/rest/v1/messages'));
  const inboxMessages=JSON.parse(message.options.body);
  assert.equal(inboxMessages.length,2);
  assert.deepEqual(inboxMessages.map(item=>item.user_id),[referrerId,'33333333-3333-4333-8333-333333333333']);
  assert.ok(inboxMessages[0].body.includes('FRIEND12345678'));
  assert.ok(inboxMessages[1].body.includes('WELCOME12345678'));
  assert.equal(pushCalls.length,1);
  assert.deepEqual(pushCalls[0].ids,[referrerId,'33333333-3333-4333-8333-333333333333']);
});

test('admin referral rejection requires a reason and invalid decisions are rejected',async()=>{
  allowed=true;
  const short=response();
  await handler({method:'POST',headers:{},body:{referralId,decision:'reject',reason:'no'}},short);
  assert.equal(short.statusCode,400);
  const invalid=response();
  await handler({method:'POST',headers:{},body:{referralId,decision:'reward',reason:''}},invalid);
  assert.equal(invalid.statusCode,400);
});

test('non-admin requests do not reach the referral review API',async()=>{
  allowed=false;requests=[];
  const res=response();
  await handler({method:'GET',headers:{}},res);
  assert.equal(requests.length,0);
});
