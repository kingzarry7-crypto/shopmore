const test = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');

const routePath = require.resolve('../api/referrals');
const originalLoad = Module._load;
let requests = [];
const userId = '11111111-1111-4111-8111-111111111111';
const referralIds = {
  pending: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  review: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
  rewarded: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc'
};
const referredIds = {
  pending: '22222222-2222-4222-8222-222222222222',
  review: '33333333-3333-4333-8333-333333333333',
  rewarded: '44444444-4444-4444-8444-444444444444'
};
const referralRows = [
  {id:referralIds.pending,referrer_id:userId,referred_user_id:referredIds.pending,status:'pending',reward_coupon_id:null,reward_coupon_code:null,qualified_at:null,created_at:'2026-12-01T09:00:00Z',verification_submitted_at:null,verification_reviewed_at:null,verification_rejection_reason:''},
  {id:referralIds.review,referrer_id:userId,referred_user_id:referredIds.review,status:'awaiting_review',reward_coupon_id:null,reward_coupon_code:null,qualified_at:null,created_at:'2026-12-02T09:00:00Z',verification_submitted_at:'2026-12-02T10:00:00Z',verification_reviewed_at:null,verification_rejection_reason:''},
  {id:referralIds.rewarded,referrer_id:userId,referred_user_id:referredIds.rewarded,status:'rewarded',reward_coupon_id:'55555555-5555-4555-8555-555555555555',reward_coupon_code:'FRIEND12345678',qualified_at:'2026-12-03T10:00:00Z',created_at:'2026-12-03T08:00:00Z',verification_submitted_at:'2026-12-03T09:00:00Z',verification_reviewed_at:'2026-12-03T10:00:00Z',verification_rejection_reason:''}
];
const profileRows = [
  {id:referredIds.pending,full_name:'Pending Friend',created_at:'2026-12-01T09:00:00Z'},
  {id:referredIds.review,full_name:'John Doe',created_at:'2026-12-02T09:00:00Z'},
  {id:referredIds.rewarded,full_name:'Rewarded Friend',created_at:'2026-12-03T08:00:00Z'}
];
Module._load = function (request, parent, isMain) {
  if (request === './_supabase' && parent && parent.filename === routePath) {
    return {
      json(res,status,payload){res.statusCode=status;res.payload=payload;return payload;},
      async requireUser(){return {user:{id:userId}};},
      async supa(path){
        requests.push(path);
        if(path.includes('select=referral_code'))return{ok:true,async json(){return[{referral_code:'SMABC12345'}]}};
        if(path.includes('/rest/v1/customer_referrals?')){
          const marker='&id=eq.',markerAt=path.lastIndexOf(marker),detail=markerAt>=0?path.slice(markerAt+marker.length).split('&')[0]:'';
          return{ok:true,async json(){return detail?referralRows.filter(row=>row.id===detail):referralRows}};
        }
        if(path.includes('/rest/v1/profiles?select=id,full_name,created_at')){
          return{ok:true,async json(){return profileRows}};
        }
        if(path.includes('/rest/v1/discount_codes?')){
          return{ok:true,async json(){return[{id:'55555555-5555-4555-8555-555555555555',active:true,ends_at:'2027-01-01T00:00:00Z'}]}};
        }
        if(path.includes('/rest/v1/discount_redemptions?')){
          return{ok:true,async json(){return[]}};
        }
        throw new Error('Unexpected request '+path);
      }
    };
  }
  return originalLoad.call(this,request,parent,isMain);
};
const handler=require(routePath);
Module._load=originalLoad;
function response(){return{status(code){this.statusCode=code;return this;},json(payload){this.payload=payload;return payload;}}}

test('referral list returns attributed names and separates pending review from earned rewards',async()=>{
  requests=[];
  const res=response();
  await handler({method:'GET',headers:{}},res);
  assert.equal(res.statusCode,200);
  assert.equal(res.payload.referralCode,'SMABC12345');
  assert.equal(res.payload.referralUrl,'https://shopmore.best/?ref=SMABC12345');
  assert.equal(res.payload.pendingCount,2);
  assert.equal(res.payload.earnedCount,1);
  assert.equal(res.payload.referrals[0].status,'pending_verification');
  assert.equal(res.payload.referrals[1].status,'awaiting_verification');
  assert.equal(res.payload.referrals[1].name,'John Doe');
  assert.equal(res.payload.referrals[2].status,'reward_earned');
  assert.equal(res.payload.rewards[0].code,'FRIEND12345678');
  assert.ok(requests.some(path=>path.includes('referrer_id=eq.'+userId)));
  assert.ok(requests.some(path=>path.includes('/rest/v1/discount_redemptions?')));
});

test('referral detail can only be loaded by its referrer and includes approval progress',async()=>{
  requests=[];
  const res=response();
  await handler({method:'GET',url:'https://shopmore.best/api/referrals?referralId='+referralIds.review,headers:{}},res);
  assert.equal(res.statusCode,200);
  assert.equal(res.payload.referral.id,referralIds.review);
  assert.equal(res.payload.referral.name,'John Doe');
  assert.equal(res.payload.referral.status,'awaiting_verification');
  assert.equal(res.payload.referral.verificationSubmittedAt,'2026-12-02T10:00:00Z');
});

test('referral detail returns not found when record is outside the signed-in referrer account',async()=>{
  const res=response();
  const original=Module._load;
  await handler({method:'GET',url:'https://shopmore.best/api/referrals?referralId=99999999-9999-4999-8999-999999999999',headers:{}},res);
  assert.equal(res.statusCode,404);
});

test('referral endpoint rejects non-GET methods and malformed detail ids',async()=>{
  const post=response();
  await handler({method:'POST',headers:{}},post);
  assert.equal(post.statusCode,405);
  const invalid=response();
  await handler({method:'GET',url:'https://shopmore.best/api/referrals?referralId=not-a-uuid',headers:{}},invalid);
  assert.equal(invalid.statusCode,400);
});
