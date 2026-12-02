const {test}=require('node:test');
const assert=require('node:assert/strict');
const crypto=require('node:crypto');

test('client IP assertions reject spoofed, stale, malformed and unsigned headers',()=>{
 const {requestIp}=require('../api/_ai-rate-limit');
 const secret='test-only-client-ip-secret-with-32-bytes-minimum';
 process.env.SHOPMORE_CLIENT_IP_SECRET=secret;
 const ip='203.0.113.7',timestamp=String(Math.floor(Date.now()/1000)),method='POST',url='/api/support/chat?x=1';
 const canonical=[timestamp,ip,method,url].join('\\n');
 const signature=crypto.createHmac('sha256',secret).update(canonical).digest('hex');
 const req={method,url,headers:{'x-shopmore-client-ip':ip,'x-shopmore-client-ip-ts':timestamp,'x-shopmore-client-ip-signature':signature,'cf-connecting-ip':'198.51.100.2','x-forwarded-for':'192.0.2.9'},socket:{remoteAddress:'127.0.0.1'}};
 assert.equal(requestIp(req),ip);
 assert.throws(()=>requestIp({...req,headers:{...req.headers,'x-shopmore-client-ip':'192.0.2.99'}}),{code:'CLIENT_IP_ASSERTION_UNAVAILABLE'});
 assert.throws(()=>requestIp({...req,headers:{...req.headers,'x-shopmore-client-ip-ts':String(Number(timestamp)-120)}}),{code:'CLIENT_IP_ASSERTION_UNAVAILABLE'});
 assert.throws(()=>requestIp({...req,headers:{'cf-connecting-ip':'203.0.113.7','x-forwarded-for':'203.0.113.7'}}),{code:'CLIENT_IP_ASSERTION_UNAVAILABLE'});
 delete process.env.SHOPMORE_CLIENT_IP_SECRET;
 assert.throws(()=>requestIp(req),{code:'CLIENT_IP_ASSERTION_UNAVAILABLE'});
});

test('Cloudflare signs edge-observed IPs and fails closed for protected abuse-limited routes',()=>{
 const fs=require('node:fs'),worker=fs.readFileSync(require('node:path').join(__dirname,'../cloudflare/worker.mjs'),'utf8');
 assert.match(worker,/SHOPMORE_CLIENT_IP_SECRET/);
 assert.match(worker,/crypto\.subtle\.sign\('HMAC'/);
 assert.match(worker,/headers\.delete\('x-shopmore-client-ip'\)/);
 assert.match(worker,/requiresVerifiedClientIp\(url\.pathname\)/);
 assert.match(worker,/status: 503/);
 for(const route of ['/api/visual-search','/api/support/chat','/api/support/attachment','/api/admin/auth/send-code'])assert.ok(worker.includes(route));
});

test('support attachment throttling uses shared atomic limits and verified IP only',()=>{
 const fs=require('node:fs'),p=require('node:path');
 const upload=fs.readFileSync(p.join(__dirname,'../api/support/attachment.js'),'utf8');
 const sql=fs.readFileSync(p.join(__dirname,'../supabase/migrations/20261202223000_support_attachment_rate_limit.sql'),'utf8');
 assert.match(upload,/bucket:'support_attachment',subject:requestIp\(req\),limit:8,windowSeconds:300/);
 assert.doesNotMatch(upload,/new Map\(|x-forwarded-for|cf-connecting-ip/);
 assert.match(sql,/support_attachment/);
 assert.match(sql,/pg_advisory_xact_lock/);
 assert.match(sql,/to service_role/i);
});
