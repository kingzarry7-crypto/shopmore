const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');

test('storefront header has a notification bell with an unread count that opens the inbox', () => {
  const html = read('index.html');
  assert.match(html, /id="notification-bell"[^>]+href="#\/account\/inbox"/);
  assert.match(html, /id="notification-count"/);
  assert.match(html, /function refreshNotificationBadge\(force\)/);
  assert.match(html, /setInterval\(function\(\)\{if\(profile\)refreshNotificationBadge\(true\)\},60000\)/);
  assert.match(html, /filter\(function\(message\)\{return !message\.read_at\}\)/);
  assert.match(html, /lux-notification-bell/);
  assert.match(html, /grid-template-columns:32px minmax\(0,1fr\) 34px 34px 34px/);
  assert.match(html, /grid-template-columns:36px minmax\(0,1fr\) 36px 36px 36px minmax\(0,1\.5fr\) auto/);
  assert.match(html, /shopmore-notification-bell-header-inbox-fix/);
  assert.match(html, /lux-notification-bell/);
  assert.match(html, /lux-profile-link/);
  assert.match(html, /tap any message to read it/);
  assert.match(html, /data-inbox-back/);
});

test('customer inbox labels promotions, important warnings, order updates and support messages', () => {
  const html = read('index.html');
  const messagesApi = read('api/messages.js');
  assert.match(html, /categoryLabel=\(\{promotion:"Promotion",warning:"Important notice",order:"Order update",support:"Support"/);
  assert.match(html, /inbox-category-warning/);
  assert.match(messagesApi, /select=id,title,body,category,read_at,created_at/);
});

test('admin can broadcast categorized notices and promotion broadcasts require marketing opt-in', () => {
  const adminHtml = read('admin.html');
  const api = read('api/admin/messages.js');
  assert.match(adminHtml, /name="category"/);
  assert.match(adminHtml, /Promotion · opted-in customers only/);
  assert.match(adminHtml, /Important warning · all customers/);
  assert.match(adminHtml, /confirm\('Send this '/);
  assert.match(api, /\['announcement', 'promotion', 'warning'\]/);
  assert.match(api, /marketing_opt_in=eq\.true/);
  assert.match(api, /role=eq\.customer/);
  assert.match(api, /category, created_by: admin\.user\.id/);
  assert.match(api, /url: '\/#\/account\/inbox'/);
});

test('automatic discount announcements are saved as promotions only for opted-in customers', () => {
  const helper = read('api/_promotion-notifications.js');
  assert.match(helper, /marketing_opt_in=eq\.true/);
  assert.match(helper, /role=eq\.customer/);
  assert.match(helper, /category: 'promotion'/);
  assert.match(helper, /notifyUsers\(ids/);
});

test('order updates are categorized and the service worker refreshes and opens the inbox', () => {
  const order = read('api/_order-notifications.js');
  const worker = read('service-worker.js');
  assert.match(order, /category: 'order'/);
  assert.match(worker, /shopmore-pwa-v27-notification-bell/);
  assert.match(worker, /\/\#\/account\/inbox/);
});

test('message categories have a constrained database column and unread index', () => {
  const migration = read('supabase/migrations/20261205170000_shopmore_message_categories.sql');
  const schema = read('supabase/schema.sql');
  assert.match(migration, /add column if not exists category text not null default 'announcement'/);
  assert.match(migration, /'announcement', 'promotion', 'warning', 'order', 'support'/);
  assert.match(migration, /messages_user_unread_created_idx/);
  assert.match(schema, /category text not null default 'announcement'/);
});
