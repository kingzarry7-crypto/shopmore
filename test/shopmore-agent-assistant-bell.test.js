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
  assert.doesNotMatch(tracking, /wa\.me/);
  assert.match(orderPanels, /data-open-inbox-support/);
  assert.match(orderPanels, /Contact ShopMore Agent Assistant/);
  assert.match(orderPanels, /Open ShopMore Agent Assistant/);
  assert.doesNotMatch(orderPanels, /wa\.me/);
  assert.ok(html.includes('button.dataset.orderCode'));
  assert.ok(html.includes('launch.click()'));
});

test('Inbox is hidden from the Account dashboard but remains a standalone account section', () => {
  assert.ok(html.includes('account-dashboard #customer-messages{display:none!important}'));
  assert.ok(html.includes('inbox:["customer-messages","Inbox"]'));
  const renderer = html.slice(html.indexOf('function renderAccountSectionPage'), html.indexOf('function openSettingsPanel'));
  assert.match(renderer, /visibleSection/);
  assert.match(renderer, /account-section-page/);
});

test('notification bell displays unread count and shakes only when sound is enabled', () => {
  assert.ok(html.includes('id="notification-bell" href="#/account/inbox"'));
  assert.ok(html.includes('id="notification-count"'));
  assert.ok(html.includes('function refreshNotificationBadge(force)'));
  assert.ok(html.includes('shopmore_notification_sound'));
  assert.ok(html.includes('data-notification-sound'));
  assert.ok(html.includes('.lux-notification-link.sound-enabled.has-unread .lux-notification-icon'));
  assert.ok(html.includes('prefers-reduced-motion:reduce'));
});

test('the visible stray literal backslash-n between homepage head styles is removed', () => {
  assert.equal(html.includes('</style>\n\\n<style id="shopmore-account-reference-design-v2">'), false);
});
