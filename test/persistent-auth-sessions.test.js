const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');

test('admin restores the persistent shared Supabase session before showing sign-in', () => {
  const html = read('admin.html');
  assert.match(html, /persistSession:true/);
  assert.match(html, /autoRefreshToken:true/);
  assert.match(html, /storageKey:'sb-'\+projectRef\+'-auth-token'/);
  assert.match(html, /async function restoreAdminSession\(\)/);
  assert.match(html, /await restoreAdminSession\(\)/);
  assert.match(html, /SIGNED_OUT/);
  assert.match(html, /async function checkAdmin\(t\)/);
  assert.match(html, /Your saved sign-in has not been cleared/);
});

test('customer and business sessions remain persistent and auto-refresh across page loads', () => {
  const customer = read('index.html');
  const seller = read('seller-dashboard.html');
  const settings = read('seller-settings.html');
  const application = read('supplier-application.html');
  for (const [name, source] of [['customer', customer], ['seller dashboard', seller], ['seller settings', settings], ['supplier application', application]]) {
    assert.match(source, /persistSession:true/, name + ' must persist its Supabase session');
    assert.match(source, /autoRefreshToken:true/, name + ' must refresh expiring sessions');
  }
  assert.match(seller, /async function restoreSellerSession\(config\)/);
  assert.match(settings, /async function restoreSellerSession\(config\)/);
});
