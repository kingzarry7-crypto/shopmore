const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');

test('tracking and order support actions open the in-app ShopMore Agent Assistant', () => {
  const tracking = html.slice(html.indexOf('function track(){'), html.indexOf('function success(){'));
  const orderPanels = html.slice(html.indexOf('function shopMoreOrderTrackingPanel'), html.indexOf('function orderDetails(){'));
  assert.match(tracking, /data-open-inbox-support/);
  assert.match(tracking, /Open ShopMore Agent Assistant/);
  assert.doesNotMatch(tracking, /wa\\.me/);
  assert.match(orderPanels, /data-open-inbox-support/);
  assert.match(orderPanels, /Contact ShopMore Agent Assistant/);
  assert.match(orderPanels, /Open ShopMore Agent Assistant/);
  assert.doesNotMatch(orderPanels, /wa\\.me/);
  assert.match(html, /button\\.dataset\\.orderCode/);
  assert.match(html, /launch\\.click\\(\\)/);
});

test('Inbox is hidden from the Account dashboard but remains a standalone account section', () => {
  assert.match(html, /account-dashboard #customer-messages\\{display:none!important\\}/);
  assert.match(html, /inbox:\\["customer-messages","Inbox"\\]/);
  const renderer = html.slice(html.indexOf('function renderAccountSectionPage'), html.indexOf('function openSettingsPanel'));
  assert.match(renderer, /visibleSection/);
  assert.match(renderer, /account-section-page/);
});

test('notification bell displays unread count and shakes only when sound is enabled', () => {
  assert.match(html, /id="notification-bell" href="#\\/account\\/inbox"/);
  assert.match(html, /id="notification-count"/);
  assert.match(html, /function refreshNotificationBadge\\(force\\)/);
  assert.match(html, /shopmore_notification_sound/);
  assert.match(html, /data-notification-sound/);
  assert.match(html, /lux-notification-link\\.sound-enabled\\.has-unread .lux-notification-icon/);
  assert.match(html, /prefers-reduced-motion:reduce/);
});

test('the visible stray literal backslash-n between homepage head styles is removed', () => {
  assert.doesNotMatch(html, /<\\/style>\\s*\\\\n\\s*<style id="shopmore-account-reference-design-v2">/);
});
