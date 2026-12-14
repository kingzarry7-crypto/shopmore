const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const server = fs.readFileSync(path.join(root, 'server.js'), 'utf8');

test('every non-navigation settings item has a real action target', () => {
  for (const action of ['security', 'country', 'language', 'currency', 'privacy', 'permissions', 'safety', 'messages', 'policies']) {
    assert.match(html, new RegExp('data-settings-action="' + action + '"'), action + ' settings action is wired');
  }
  assert.match(html, /function openSettingsPanel\(action\)/);
  assert.match(html, /href="#\/payment-info"/);
  assert.doesNotMatch(html, /href="#\/payment-info" data-settings-action="payments"/);
  assert.match(html, /data-enable-customer-push/);
});

test('customer preferences are served by an authenticated API route', () => {
  const apiPath = path.join(root, 'api', 'preferences.js');
  assert.equal(fs.existsSync(apiPath), true, 'customer preferences API exists');
  assert.match(server, /'\/api\/preferences': '\.\/api\/preferences\.js'/);
  const api = fs.readFileSync(apiPath, 'utf8');
  assert.match(api, /requireUser/);
  assert.match(api, /marketing_opt_in/);
  assert.match(api, /preferences/);
  assert.match(api, /req\.method === 'GET'/);
  assert.match(api, /req\.method !== 'PATCH'/);
});

test('notification preferences persist through the account API, not browser-only storage', () => {
  assert.match(html, /saveSettingsPreference/);
  assert.match(html, /\/api\/preferences/);
  assert.doesNotMatch(html, /localStorage\.setItem\(['"]shopmore_settings_preferences/);
});

test('the App permissions panel explains that browser permission alone does not deliver push alerts', () => {
  assert.match(html, /ShopMore supports phone push notifications/i);
  assert.match(html, /SMS and customer email alerts are not connected yet/i);
});

test('customer themes open on their own page instead of being listed inside general settings', () => {
  assert.ok(html.includes('href="#/settings/themes"'));
  assert.ok(html.includes('function themesPage()'));
  assert.ok(html.includes('route.route==="themes"?themesPage():'));
  const settingsStart = html.indexOf('function settingsPage()');
  const settingsEnd = html.indexOf('function ', settingsStart + 20);
  const settings = html.slice(settingsStart, settingsEnd);
  assert.doesNotMatch(settings, /data-theme-choice=/);
  for (const theme of ['signature','ocean','midnight','rose','forest','lavender','sunset','minimal','amoled','coffee','arctic','burgundy']) assert.ok(html.includes('data-theme-choice="'+theme+'"'));
  assert.match(html,/saveShopMoreTheme/);
  const api=fs.readFileSync(path.join(root,'api','preferences.js'),'utf8');
  assert.match(api,/Choose a supported ShopMore theme/);
});
  assert.match(html, /href="#\\/settings\\/themes"/);
  assert.match(html, /function themesPage\\(\\)/);
  assert.match(html, /route\\.route==="themes"\\?themesPage\\(\\)/);
  const settingsStart = html.indexOf('function settingsPage()');
  const settingsEnd = html.indexOf('function ', settingsStart + 20);
  const settings = html.slice(settingsStart, settingsEnd);
  assert.doesNotMatch(settings, /data-theme-choice=/);
  for (const theme of ['signature','ocean','midnight','rose','forest','lavender','sunset','minimal','amoled','coffee','arctic','burgundy']) assert.match(html, new RegExp('data-theme-choice="'+theme+'"'));
  assert.match(html,/saveShopMoreTheme/);
  const api=fs.readFileSync(path.join(root,'api','preferences.js'),'utf8');
  assert.match(api,/Choose a supported ShopMore theme/);
});
