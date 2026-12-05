const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const root=path.join(__dirname,'..');
const read=file=>fs.readFileSync(path.join(root,file),'utf8');
test('admin visitor analytics is mounted behind the existing admin shell',()=>{
 const admin=read('admin.html'),server=read('server.js'),api=read('api/admin/visitor-analytics.js');
 assert.match(admin,/data-tab="visitor-analytics"/);
 assert.match(admin,/tab==='visitor-analytics'\?visitorAnalyticsView\(\)/);
 assert.match(admin,/loadVisitorAnalytics\(\)/);
 assert.match(server,/\/api\/admin\/visitor-analytics/);
 assert.match(api,/requireAdmin/);
});
test('GA4 credentials stay server-side and reports are read-only',()=>{
 const api=read('api/admin/visitor-analytics.js'),admin=read('admin.html');
 assert.match(api,/GA4_SERVICE_ACCOUNT_JSON/);
 assert.match(api,/analytics\.readonly/);
 assert.match(api,/runRealtimeReport/);
 assert.match(api,/runReport/);
 assert.doesNotMatch(admin,/GA4_SERVICE_ACCOUNT_JSON\s*[:=]/);
 assert.doesNotMatch(api,/SUPABASE_SERVICE_ROLE_KEY|payment_status.*PATCH/i);
});
test('analytics date range is bounded and visitor reports are limited',()=>{
 const api=read('api/admin/visitor-analytics.js');
 assert.match(api,/Math\.max\(7,Math\.min\(90/);
 assert.match(api,/limit:8/);
 assert.match(api,/limit:7/);
});
