const { test } = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const net = require('node:net');
const path = require('node:path');

const root = path.resolve(__dirname, '..');

async function freePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const port = server.address().port;
      server.close(error => error ? reject(error) : resolve(port));
    });
  });
}

test('Railway server mounts the protected admin APIs used by the current dashboard', async t => {
  const port = await freePort();
  const child = spawn(process.execPath, [path.join(root, 'server.js')], {
    cwd: root,
    env: { ...process.env, PORT: String(port) },
    stdio: 'ignore'
  });
  const origin = 'http://127.0.0.1:' + port;
  t.after(async () => {
    if (child.exitCode !== null) return;
    child.kill('SIGTERM');
    await new Promise(resolve => {
      const timeout = setTimeout(() => { child.kill('SIGKILL'); resolve(); }, 1500);
      child.once('exit', () => { clearTimeout(timeout); resolve(); });
    });
  });

  let ready = false;
  for (let i = 0; i < 60; i += 1) {
    try {
      const response = await fetch(origin + '/api/health');
      if (response.ok) { ready = true; break; }
    } catch {}
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  assert.equal(ready, true, 'server should start');

  const paths = [
    '/api/track-order',
    '/api/flutterwave/create',
    '/api/flutterwave/verify',
    '/api/flutterwave/webhook',
    '/api/admin/abandoned-carts',
    '/api/admin/coupons',
    '/api/admin/customers',
    '/api/admin/delivery',
    '/api/admin/inventory',
    '/api/admin/inventory-history',
    '/api/admin/order-activity?orderId=invalid',
    '/api/admin/refund-order',
    '/api/admin/reject-payment',
    '/api/admin/store-settings',
    '/api/admin/verify-payment',
    '/api/admin/support',
    '/api/support/attachment',
    '/api/referrals',
    '/api/account'
  ];
  for (const pathname of paths) {
    const response = await fetch(origin + pathname);
    assert.notEqual(response.status, 404, pathname + ' must be mounted by Railway');
    assert.equal(response.status, pathname === '/api/track-order' || pathname === '/api/flutterwave/webhook' || pathname === '/api/support/attachment' ? 405 : 401, pathname + ' should enforce its intended access policy');
  }
});


test('saved items API is mounted and requires customer authentication',async t=>{const port=await freePort();const child=spawn(process.execPath,[path.join(root,'server.js')],{cwd:root,env:{...process.env,PORT:String(port)},stdio:'ignore'});const origin='http://127.0.0.1:'+port;t.after(async()=>{if(child.exitCode!==null)return;child.kill('SIGTERM');await new Promise(resolve=>{const timeout=setTimeout(()=>{child.kill('SIGKILL');resolve()},1500);child.once('exit',()=>{clearTimeout(timeout);resolve()})})});let ready=false;for(let i=0;i<60;i++){try{if((await fetch(origin+'/api/health')).ok){ready=true;break}}catch{}await new Promise(resolve=>setTimeout(resolve,100))}assert.equal(ready,true);assert.equal((await fetch(origin+'/api/wishlist')).status,401)});


test('seller portal paths and seller API endpoints are retired', async t => {
  const port = await freePort();
  const child = spawn(process.execPath, [path.join(root, 'server.js')], { cwd: root, env: { ...process.env, PORT: String(port) }, stdio: 'ignore' });
  const origin = 'http://127.0.0.1:' + port;
  t.after(async () => { if (child.exitCode !== null) return; child.kill('SIGTERM'); await new Promise(resolve => { const timeout = setTimeout(() => { child.kill('SIGKILL'); resolve(); }, 1500); child.once('exit', () => { clearTimeout(timeout); resolve(); }); }); });
  let ready = false;
  for (let i = 0; i < 60; i += 1) { try { if ((await fetch(origin + '/api/health')).ok) { ready = true; break; } } catch {} await new Promise(resolve => setTimeout(resolve, 100)); }
  assert.equal(ready, true);
  for (const pathname of ['/seller', '/seller/', '/seller.html', '/api/seller/apply', '/api/seller/billing', '/api/seller/dashboard', '/api/seller/products']) assert.equal((await fetch(origin + pathname)).status, 404, pathname + ' must be retired');
});


test('account deletion API is mounted and accepts its typed-confirmation DELETE request body', async t => {
  const port = await freePort();
  const child = spawn(process.execPath, [path.join(root, 'server.js')], { cwd: root, env: { ...process.env, PORT: String(port) }, stdio: 'ignore' });
  const origin = 'http://127.0.0.1:' + port;
  t.after(async () => { if (child.exitCode !== null) return; child.kill('SIGTERM'); await new Promise(resolve => { const timeout = setTimeout(() => { child.kill('SIGKILL'); resolve(); }, 1500); child.once('exit', () => { clearTimeout(timeout); resolve(); }); }); });
  let ready = false;
  for (let i = 0; i < 60; i += 1) { try { if ((await fetch(origin + '/api/health')).ok) { ready = true; break; } } catch {} await new Promise(resolve => setTimeout(resolve, 100)); }
  assert.equal(ready, true);
  const response = await fetch(origin + '/api/account', { method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ confirmation: 'DELETE' }) });
  assert.equal(response.status, 401, 'route must exist and require an authenticated customer');
  assert.deepEqual(await response.json(), { error: 'Login required' });
});
