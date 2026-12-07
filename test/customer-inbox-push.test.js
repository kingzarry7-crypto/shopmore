const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');

test('customer inbox is rendered by the account page as clickable inbox rows that open a dedicated message view', () => {
  const html = read('index.html');
  const account = html.slice(html.indexOf('function account()'), html.indexOf('function openSettingsPanel('));
  assert.match(account, /class="panel account-panel shopmore-inbox"/);
  assert.match(account, /class="inbox-message-open"/);
  assert.match(account, /data-inbox-open=/);
  assert.match(account, /inbox-message-detail/);
  assert.match(account, /inbox-unread-badge/);
  assert.match(account, /data-inbox-list/);
  assert.match(account, /data-inbox-detail/);
  assert.match(account, /data-inbox-back/);
  assert.match(account, /data-enable-push/);
  assert.ok(html.includes('document.querySelectorAll("[data-inbox-open]")'));
  assert.ok(html.includes('document.querySelectorAll("[data-inbox-back]")'));
  assert.match(html, /background:#dc2626/);
  assert.match(html, /shopmore-inbox-design/);
});

test('inbox enhancement script does not replace account markup after rendering', () => {
  const inbox = read('assets/inbox.js');
  assert.match(inbox, /window\.shopMoreEnablePush = enablePush/);
  assert.doesNotMatch(inbox, /new MutationObserver\(scan\)/);
});

test('push notifications require permission and a server-configured VAPID key', () => {
  const inbox = read('assets/inbox.js');
  const api = read('api/push-subscriptions.js');
  assert.match(inbox, /Notification\.requestPermission/);
  assert.match(inbox, /pushManager\.subscribe/);
  assert.match(api, /VAPID_PUBLIC_KEY/);
  assert.match(api, /requireUser/);
});

test('service worker displays push messages while the app is not open and opens the inbox on tap', () => {
  const worker = read('service-worker.js');
  assert.match(worker, /addEventListener\("push"/);
  assert.match(worker, /showNotification/);
  assert.match(worker, /addEventListener\("notificationclick"/);
  assert.match(worker, /#\/account/);
});

test('admin messages are saved in the inbox and trigger push delivery to subscribed devices', () => {
  const handler = read('api/admin/messages.js');
  const push = read('api/_push.js');
  assert.match(handler, /notifyUsers\(ids/);
  assert.match(handler, /messages/);
  assert.match(push, /sendNotification/);
  assert.match(push, /statusCode === 410/);
});

test('push subscriptions are private to the authenticated account and service role', () => {
  const api = read('api/push-subscriptions.js');
  const sql = read('supabase/migrations/20261105120000_shopmore_web_push.sql');
  assert.match(api, /user_id: userId/);
  assert.match(api, /requireUser/);
  assert.match(sql, /user_id uuid not null references public\.profiles/);
  assert.match(sql, /revoke all on public\.push_subscriptions from anon, authenticated/i);
  assert.match(sql, /grant all on public\.push_subscriptions to service_role/i);
});

test('inbox reference design includes search, category filters and responsive list/detail screens', () => {
  const html = read('index.html');
  const account = html.slice(html.indexOf('function account()'), html.indexOf('function openSettingsPanel('));
  assert.match(account, /id="inbox-search"[^>]*data-inbox-search/);
  assert.match(account, /data-inbox-filter="all"/);
  assert.match(account, /data-inbox-filter="order"/);
  assert.match(account, /data-inbox-filter="promotion"/);
  assert.match(account, /data-inbox-filter="support"/);
  assert.match(account, /data-inbox-mark-all-read/);
  assert.match(account, /inbox-notify-banner/);
  assert.match(account, /inbox-detail-heading/);
  assert.match(account, /inbox-order-card/);
  assert.match(account, /inbox-progress-card/);
  assert.match(account, /data-inbox-delete=/);
  assert.match(account, /data-inbox-mark-unread=/);
  assert.match(html, /function inboxRenderTracking/);
  assert.match(html, /api\("\/api\/track-order"/);
  assert.match(html, /api\("\/api\/messages",\{id:id\},"DELETE"\)/);
  assert.match(html, /assets\/inbox\.js\?v=20261207-inbox-reference1/);
  assert.match(html, /shopmore-inbox-reference-design-v1/);
});

test('inbox detail support and order actions connect to existing ShopMore services', () => {
  const html = read('index.html');
  assert.match(html, /shopmore-support-launch/);
  assert.match(html, /data-open-inbox-support>▢ Contact ShopMore agent/);\n  assert.match(html, /Hello ShopMore agent, I need help with delivery for order/);
  assert.match(html, /href="#\/track\?order=/);
});
