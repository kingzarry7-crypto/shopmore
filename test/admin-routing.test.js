const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const net = require('node:net');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
let child;
let origin;

async function freePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      server.close(error => error ? reject(error) : resolve(address.port));
    });
  });
}

async function startServer(adminPath) {
  const port = await freePort();
  const env = { ...process.env, PORT: String(port) };
  delete env.ADMIN_PATH;
  if (adminPath !== undefined) env.ADMIN_PATH = adminPath;
  child = spawn(process.execPath, [path.join(root, 'server.js')], {
    cwd: root,
    env,
    stdio: 'ignore'
  });
  origin = 'http://127.0.0.1:' + port;

  for (let attempt = 0; attempt < 60; attempt += 1) {
    if (child.exitCode !== null) throw new Error('Shop More server exited before becoming ready');
    try {
      const response = await fetch(origin + '/api/health');
      if (response.ok) return;
    } catch {}
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  throw new Error('Shop More server did not become ready');
}

async function stopServer() {
  if (!child || child.exitCode !== null) return;
  child.kill('SIGTERM');
  await new Promise(resolve => {
    const timeout = setTimeout(() => {
      child.kill('SIGKILL');
      resolve();
    }, 1500);
    child.once('exit', () => {
      clearTimeout(timeout);
      resolve();
    });
  });
}

test('public admin URLs are not exposed when ADMIN_PATH is unset', async t => {
  await startServer();
  t.after(stopServer);

  for (const pathname of ['/admin', '/admin/', '/admin.html']) {
    const response = await fetch(origin + pathname);
    assert.equal(response.status, 404, pathname + ' must not expose the admin page');
  }
});

test('only the exact configured private path serves the admin page', async t => {
  await startServer('/owner-control-9f42');
  t.after(stopServer);

  const privatePage = await fetch(origin + '/owner-control-9f42');
  assert.equal(privatePage.status, 200);
  assert.match(await privatePage.text(), /Shop ?More Admin/);

  for (const pathname of ['/admin', '/admin.html']) {
    const response = await fetch(origin + pathname);
    assert.equal(response.status, 404, pathname + ' must not expose the admin page');
  }

  for (const pathname of ['/owner-control-9f42/extra', '/owner-control-9f4']) {
    const response = await fetch(origin + pathname);
    assert.doesNotMatch(await response.text(), /Shop ?More Admin/, pathname + ' must not serve the admin page');
  }
});
