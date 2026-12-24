const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');

test('admin activity migration covers registrations and key store events without duplicate registration alerts', () => {
  const sql = read('supabase/migrations/20261224140000_admin_store_event_notifications.sql');
  for (const table of ['profiles', 'orders', 'seller_accounts', 'contact_messages', 'support_messages', 'product_reviews', 'supplier_product_listings', 'supplier_b2b_orders', 'newsletter_subscribers']) {
    assert.match(sql, new RegExp('create trigger notify_admin_after_[a-z_]+[^;]* on public\\.' + table, 'i'));
  }
  assert.match(sql, /from public\.admin_allowlist/i);
  assert.match(sql, /insert into public\.messages \(user_id, title, body, created_by\)/i);
  assert.match(sql, /drop trigger if exists notify_admin_after_customer_profile_created/i);
  assert.match(sql, /revoke all on function private\.notify_admin_store_event\(\) from public, anon, authenticated/i);
});

test('admin notifications endpoint is admin-only and limits reads and updates to the current admin', () => {
  const endpoint = read('api/admin/notifications.js');
  assert.match(endpoint, /requireAdmin\(req, res\)/);
  assert.match(endpoint, /user_id=eq\.' \+ encodeURIComponent\(admin\.user\.id\)/);
  assert.match(endpoint, /created_by=is\.null/);
  assert.match(endpoint, /limit=100/);
  assert.match(endpoint, /method === 'PATCH'/);
  assert.match(endpoint, /read_at: new Date\(\)\.toISOString\(\)/);
  assert.match(read('server.js'), /'\/api\/admin\/notifications': '\.\/api\/admin\/notifications\.js'/);
});

test('admin dashboard polls and displays new store activity alerts', () => {
  const admin = read('admin.html');
  assert.match(admin, /data-tab="notifications"/);
  assert.match(admin, /function adminNotificationsView\(\)/);
  assert.match(admin, /function loadAdminNotifications\(silent\)/);
  assert.match(admin, /new Notification\('ShopMore Admin/);
  assert.match(admin, /},20000\)/);
  assert.match(admin, /data-admin-notification-read/);
});
