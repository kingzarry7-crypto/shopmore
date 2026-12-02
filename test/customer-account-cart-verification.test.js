const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const read = p => fs.readFileSync(path.join(__dirname, '..', p), 'utf8');

test('cart page uses the existing subtotal calculator and responds to quantity edits', () => {
  const html = read('index.html');
  const cartPage = html.slice(html.indexOf('function cartPage()'), html.indexOf('function checkout()'));
  assert.match(html, /function sub\(\)/);
  assert.doesNotMatch(cartPage, /subtotal\(\)/);
  assert.match(html, /data-qty-input/);
  assert.match(html, /if\(t\.getAttribute\("data-qty-input"\)!==null\)/);
});

test('customer account includes functional profile and reusable address controls', () => {
  const html = read('index.html');
  assert.match(html, /id="account-details-form"/);
  assert.match(html, /id="customer-address-form"/);
  assert.match(html, /data-delete-address/);
  assert.match(html, /data-saved-address/);
  assert.match(html, /async function checkout\(\)/);
  assert.match(html, /api\("\/api\/addresses"/);
});

test('email verification automatically continues with the verified Supabase session', () => {
  const html = read('index.html');
  const verify = html.slice(html.indexOf('async function verifyEmailOtp'), html.indexOf('async function sendPhoneOtp'));
  assert.match(verify, /verifyOtp\(\{email:pendingEmailSignup\.email,token:code,type:"signup"\}\)/);
  assert.ok(verify.includes('if(!/^\\d{8}$/.test(code))'));
  assert.match(verify, /hydrate\(vr\.data\.session\.access_token\)/);
  assert.match(verify, /closeModal\(\)/);
  assert.match(verify, /toast\("Email verified"\)/);
  assert.doesNotMatch(verify, /signInWithPassword/);
});

test('saved addresses are scoped to the authenticated user and RLS owner', () => {
  const api = read('api/addresses.js');
  const sql = read('supabase/migrations/202611030001_customer_addresses.sql');
  assert.ok(api.includes("'&user_id=eq.' + encodeURIComponent(userId)"));
  assert.match(api, /const userId = session\.user\.id/);
  assert.match(sql, /using \(user_id = auth\.uid\(\)\)/i);
  assert.match(sql, /with check \(user_id = auth\.uid\(\)\)/i);
});


test('default address changes use one atomic, owner-scoped database transaction', () => {
  const api = read('api/addresses.js');
  const migration = read('supabase/migrations/20261202200000_atomic_customer_default_address.sql');
  assert.match(api, /set_customer_default_address/);
  assert.match(api, /p_user_id: userId/);
  assert.match(api, /p_address_id:\\s*req\\.method\\s*===\\s*'PATCH'\\s*\\?\\s*id\\s*:\\s*null/);
  assert.doesNotMatch(api, /customer_addresses\\?user_id=eq\\.' \\+ encodeURIComponent\\(userId\\), \\{\\s*method: 'PATCH'/);
  assert.match(migration, /pg_advisory_xact_lock/);
  assert.match(migration, /where id = p_address_id\\s+and user_id = p_user_id/i);
  assert.match(migration, /security definer/i);
  assert.match(migration, /set search_path = pg_catalog, public/i);
  assert.match(migration, /revoke all on function public\\.set_customer_default_address[\\s\\S]*from public, anon, authenticated/i);
  assert.match(migration, /grant execute on function public\\.set_customer_default_address[\\s\\S]*to service_role/i);
});

test('responsive repair defines mobile, tablet and desktop-safe layout rules', () => {
  const html = read('index.html');
  assert.match(html, /@media\(max-width:768px\)/);
  assert.match(html, /@media\(max-width:480px\)/);
  assert.match(html, /grid-template-columns:minmax\(0,1fr\)/);
  assert.match(html, /overflow-x:hidden/);
});

test('Node server exposes the authenticated saved-address API route', () => {
  const server = read('server.js');
  assert.match(server, /'\/api\/addresses': '\.\/api\/addresses\.js'/);
});

test('saved-address deletion is compatible with the server DELETE body parser', () => {
  const api = read('api/addresses.js');
  const html = read('index.html');
  assert.match(api, /req\.query && req\.query\.id/);
  assert.match(html, /api\("\/api\/addresses\?id="\+encodeURIComponent\(b\.dataset\.deleteAddress\),undefined,"DELETE"\)/);
});

test('saved addresses can be selected to prefill checkout delivery details', () => {
  const html = read('index.html');
  assert.match(html, /data-saved-address/);
  assert.match(html, /option\.dataset\[key\]/);
});


test('customer account loads, displays, and marks in-app messages as read', () => {
  const html = read('index.html');
  const account = html.slice(html.indexOf('function account()'), html.indexOf('function settingsPage()'));
  assert.match(account, /api\("\/api\/messages",undefined,"GET"\)/);
  assert.match(account, /id="customer-messages"/);
  assert.match(account, /data-inbox-open=/);
  assert.match(account, /data-inbox-detail/);
  assert.match(html, /api\("\/api\/messages",\{id:b\.dataset\.inboxOpen\},"PATCH"\)/);
});

test('messaging migration gives customers read-only access to their own messages', () => {
  const sql = read('supabase/migrations/20261103200000_shopmore_customer_messaging.sql');
  assert.match(sql, /user_id = auth\.uid\(\)/i);
  assert.match(sql, /grant update \(read_at\) on public\.messages to authenticated/i);
  assert.match(sql, /grant all on public\.messages to service_role/i);
});


test('saved items use customer ownership and display product actions',()=>{const sql=read('supabase/migrations/20261103170000_shopmore_saved_items.sql'),api=read('api/wishlist.js'),html=read('index.html');assert.ok(sql.includes('using (user_id=auth.uid())'));assert.ok(sql.includes('unique (user_id,product_id)'));assert.match(api,/requireUser/);assert.ok(api.includes('active=eq.true'));assert.match(html,/syncWishlistToAccount/);assert.match(html,/data-saved-remove/);assert.match(html,/data-saved-add/)})


test('customer dashboard distinguishes an order API failure from an empty order history', () => {
  const html = read('index.html');
  const account = html.slice(html.indexOf('function account()'), html.indexOf('function settingsPage()'));
  assert.ok(account.includes('api("/api/orders",undefined,"GET").catch'));
  assert.ok(account.includes('loadError:true'));
  assert.ok(account.includes('orderLoadError'));
  assert.ok(account.includes('Your orders could not be loaded right now'));
  assert.ok(account.includes('No orders yet'));
});
