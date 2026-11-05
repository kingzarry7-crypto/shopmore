const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');

test('customer inbox enhancement presents message previews and opens a selected message', () => {
  const inbox = read('assets/inbox.js');
  assert.match(inbox, /class="inbox-row"/);
  assert.match(inbox, /data-inbox-open/);
  assert.match(inbox, /inbox-detail/);
  assert.match(inbox, /api\('\/api\/messages'/);
  assert.match(inbox, /inbox-unread-dot/);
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
