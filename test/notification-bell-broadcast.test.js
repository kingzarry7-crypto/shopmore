const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');

test('storefront header keeps a separate animated notification bell beside cart and profile', () => {
  const html = read('index.html');
  assert.match(html, /id="notification-bell"/);
  assert.match(html, /class="lux-notification-icon"/);
  assert.match(html, /id="notification-count"/);
  assert.ok(html.includes('href="#/account/inbox"'));
  assert.match(html, /data-notification-sound/);
  assert.match(html, /shopmoreBellShake/);
  assert.match(html, /id="profile-avatar-link"/);
  assert.match(html, /id="account-link"/);
  assert.match(html, /grid-template-columns:32px minmax\(0,1fr\) 34px 34px/);
  assert.match(html, /grid-template-columns:36px minmax\(0,1fr\) 36px 36px minmax\(0,1\.5fr\) auto/);
  assert.ok(html.includes('inbox:["customer-messages","Inbox"]'));
  const accountDashboard=html.slice(html.indexOf("sm-account-quick-grid"),html.indexOf("customer-messages"));
  assert.ok(!accountDashboard.includes('href="#/account/inbox"'));
});

test('customer inbox labels promotions, important warnings, order updates and support messages', () => {
  const html = read('index.html');
  const messagesApi = read('api/messages.js');
  assert.ok(html.includes('function inboxCategoryMeta(message)'));
  assert.match(html, /label:"Special offer",icon:"🎁"/);
  assert.match(html, /label:"Support reply",icon:"◉"/);
  assert.match(html, /label:"Important notice",icon:"!"/);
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
  assert.match(worker, /shopmore-pwa-v\d+-view-all-products-shimmer/);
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


test('storefront displays the live store announcement and admin broadcasts update it', () => {
  const html = read('index.html');
  const api = read('api/admin/messages.js');
  assert.match(html, /id="shopmore-store-announcement"/);
  assert.match(html, /function loadStoreAnnouncement\(\)/);
  assert.match(html, /store announcement",loadStoreAnnouncement/);
  assert.match(api, /category === 'announcement' && target === 'all'/);
  assert.match(api, /announcement: \(title \+ ' · ' \+ body\)\.slice\(0, 240\)/);
  assert.match(api, /storefrontUpdated/);
});

test('admin customer notification send button uses a Telegram-style flight and sent confirmation', () => {
  const adminHtml = read('admin.html');
  assert.match(adminHtml, /class="btn primary sm-telegram-send"/);
  assert.match(adminHtml, /class="sm-send-plane"/);
  assert.match(adminHtml, /@keyframes shopmorePlaneLaunch/);
  assert.match(adminHtml, /@keyframes shopmorePlaneArrive/);
  assert.match(adminHtml, /prefers-reduced-motion:reduce/);
  assert.match(adminHtml, /button\.classList\.add\('is-sending'\)/);
  assert.match(adminHtml, /button\.classList\.add\('is-sent'\)/);
  assert.match(adminHtml, /button\.classList\.add\('is-error'\)/);
});
