const test = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const net = require('node:net');

async function freePort() {
  const server = net.createServer();
  await new Promise((resolve, reject) => server.listen(0, '127.0.0.1', resolve).once('error', reject));
  const port = server.address().port;
  await new Promise(resolve => server.close(resolve));
  return port;
}

test('server registers public and admin promotion API routes', { timeout: 15000 }, async t => {
  const port = await freePort();
  const child = spawn(process.execPath, ['server.js'], {
    cwd: process.cwd(),
    env: { ...process.env, PORT: String(port), SUPABASE_URL: '', SUPABASE_SERVICE_ROLE_KEY: '', SUPABASE_PUBLISHABLE_KEY: '' },
    stdio: ['ignore', 'pipe', 'pipe']
  });
  let startup = '';
  child.stdout.on('data', chunk => { startup += chunk.toString(); });
  child.stderr.on('data', chunk => { startup += chunk.toString(); });
  t.after(() => { if (!child.killed) child.kill('SIGTERM'); });

  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Server did not start: ' + startup)), 8000);
    child.stdout.on('data', chunk => {
      if (chunk.toString().includes('Shop More server listening')) {
        clearTimeout(timer);
        resolve();
      }
    });
    child.once('exit', code => {
      clearTimeout(timer);
      reject(new Error('Server exited before startup (' + code + '): ' + startup));
    });
  });

  const admin = await fetch('http://127.0.0.1:' + port + '/api/admin/promotions');
  assert.equal(admin.status, 401, 'admin route must reach authentication, not return API route not found');
  assert.match((await admin.json()).error, /login required/i);

  const publicResponse = await fetch('http://127.0.0.1:' + port + '/api/promotions');
  assert.equal(publicResponse.status, 503, 'public promotions route must report missing backend configuration');
  assert.match((await publicResponse.json()).error, /temporarily unavailable/i);
});
