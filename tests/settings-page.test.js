const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');

const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');

function loadSettingsPage(profile, preferences = {}) {
  const start = html.indexOf('function settingsPage(){');
  assert.notEqual(start, -1, 'settingsPage production renderer exists');
  const end = html.indexOf('\nfunction ', start + 1);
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
  vm.runInNewContext(source + '\nthis.renderSettings = settingsPage;', context);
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
  assert.ok(markup.includes('<h1>Settings</h1>'));
  assert.ok(markup.includes('Ada Customer'));
  assert.ok(markup.includes('href="#/checkout"'));
  assert.ok(markup.includes('data-settings-password'));
  assert.ok(markup.includes('data-settings-share'));
  assert.ok(markup.includes('data-settings-switch'));
  assert.ok(markup.includes('data-signout'));
  assert.ok(markup.includes('settings-privacy'));
  assert.ok(markup.includes('settings-permissions'));
  assert.ok(markup.includes('settings-safety'));
});

test('settings page escapes customer-controlled profile names', () => {
  const markup = loadSettingsPage({
    user: { email: 'customer@example.com', user_metadata: { full_name: '<img src=x onerror=alert(1)>' } },
    profile: {}
  });
  assert.ok(markup.includes('&lt;img src=x onerror=alert(1)&gt;'));
  assert.ok(!markup.includes('<img src=x onerror=alert'));
});

test('saved local preferences control the rendered switch defaults', () => {
  const markup = loadSettingsPage({
    user: { email: 'customer@example.com', user_metadata: {} },
    profile: {}
  }, { orderUpdates: false, promotions: true });
  const orderSwitch = markup.match(/data-setting-pref="orderUpdates"([^>]*)>/);
  assert.ok(orderSwitch, 'order updates switch is rendered');
  assert.ok(!orderSwitch[1].includes('checked'), 'disabled order updates switch is unchecked');
  assert.ok(markup.includes('data-setting-pref="promotions" checked'));
});

test('settings page surfaces remain readable with the dark storefront theme', () => {
  assert.match(html, /\.settings-page \.settings-group\{background:#1a1a1d!important;border-color:#2e2e33!important\}/);
  assert.match(html, /\.settings-page \.settings-row\{background:#1a1a1d!important;color:#f2efe8!important/);
  assert.match(html, /\.settings-page \.settings-row-icon\{background:#26262a!important;color:#d4af6a!important\}/);
  assert.match(html, /\.settings-page \.settings-note\{background:#1a1a1d!important/);
  assert.match(html, /@media\(max-width:520px\)\{\.settings-page \.settings-row\{min-width:0\}/);
});
