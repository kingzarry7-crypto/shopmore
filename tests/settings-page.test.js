const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');

const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');

function loadSettingsPage(profile, preferences = {}) {
  const start = html.indexOf('function settingsPage(){');
  assert.notEqual(start, -1, 'settingsPage production renderer exists');
  const end = html.indexOf('\\nfunction ', start + 1);
  assert.notEqual(end, -1, 'settingsPage renderer has a function boundary');
  const source = html.slice(start, end);
  const context = {
    profile,
    read(key, fallback) {
      assert.equal(key, 'shopmore_settings_preferences');
      return { ...fallback, ...preferences };
    },
    esc(value) {
      return String(value).replace(/[&<>"']/g, char => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
      })[char]);
    }
  };
  vm.runInNewContext(source + '\\nthis.renderSettings = settingsPage;', context);
  return context.renderSettings();
}

test('settings page requires sign-in before showing account settings', () => {
  const markup = loadSettingsPage(null);
  assert.match(markup, /Login required/);
  assert.match(markup, /data-login/);
  assert.doesNotMatch(markup, /data-settings-password/);
});

test('signed-in customer sees settings sections and existing account destinations', () => {
  const markup = loadSettingsPage({
    user: { email: 'customer@example.com', user_metadata: { full_name: 'Ada Customer' } },
    profile: {}
  });
  assert.match(markup, /<h1>Settings<\\/h1>/);
  assert.match(markup, /Ada Customer/);
  assert.match(markup, /href="#\\/checkout"/);
  assert.match(markup, /data-settings-password/);
  assert.match(markup, /data-settings-share/);
  assert.match(markup, /data-settings-switch/);
  assert.match(markup, /data-signout/);
  assert.match(markup, /settings-privacy/);
  assert.match(markup, /settings-permissions/);
  assert.match(markup, /settings-safety/);
});

test('settings page escapes customer-controlled profile names', () => {
  const markup = loadSettingsPage({
    user: { email: 'customer@example.com', user_metadata: { full_name: '<img src=x onerror=alert(1)>' } },
    profile: {}
  });
  assert.match(markup, /&lt;img src=x onerror=alert\\(1\\)&gt;/);
  assert.doesNotMatch(markup, /<img src=x onerror=alert/);
});

test('saved local preferences control the rendered switch defaults', () => {
  const markup = loadSettingsPage({
    user: { email: 'customer@example.com', user_metadata: {} },
    profile: {}
  }, { orderUpdates: false, promotions: true });
  assert.match(markup, /data-setting-pref="orderUpdates" false/);
  assert.match(markup, /data-setting-pref="promotions" checked/);
});
