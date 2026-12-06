const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const source=fs.readFileSync(path.join(__dirname,'..','api','flutterwave','create.js'),'utf8');

test('customer Flutterwave checkout uses the server-side secret key only',()=>{
 assert.match(source,/process\.env\.FLW_SECRET_KEY\|\|process\.env\.FLUTTERWAVE_SECRET_KEY/);
 assert.match(source,/Authorization:'Bearer '\+secret/);
 assert.doesNotMatch(source,/process\.env\.FLUTTERWAVE_PUBLIC_KEY/);
});

test('production checkout refuses a Flutterwave test secret key',()=>{
 assert.match(source,/process\.env\.NODE_ENV==='production'&&\/_TEST-\/i\.test\(secret\)/);
 assert.match(source,/LIVE secret key/);
});

test('invalid Flutterwave authorization is reported as a server configuration issue',()=>{
 assert.match(source,/response\.status===401/);
 assert.match(source,/invalid authorization key\|authorization required\|unauthori/);
 assert.match(source,/Update FLUTTERWAVE_SECRET_KEY in Railway/);
});

test('failed Flutterwave initialization releases the reserved transaction reference only after a definitive rejection',()=>{
 assert.match(source,/let txRef='',orderId='',userId=session\.user\.id,claimed=false,releaseReservation=false/);
 assert.match(source,/releaseReservation=response\.status>=400&&response\.status<500/);
 assert.match(source,/if\(claimed&&releaseReservation&&txRef&&orderId\)/);
 assert.match(source,/flutterwave_tx_ref=eq\.'\+encodeURIComponent\(txRef\)/);
 assert.match(source,/JSON\.stringify\(\{flutterwave_tx_ref:null\}\)/);
 assert.match(source,/claimed=true/);
});

test('successful checkout returns only the hosted payment link and transaction reference',()=>{
 assert.match(source,/return json\(res,200,\{paymentLink:result\.data\.link,txRef\}\)/);
});
