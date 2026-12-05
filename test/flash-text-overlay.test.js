const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');

test('flash text overlay is opt-in and its settings are public store settings', () => {
  const settings = read('api/_store-settings.js');
  const adminApi = read('api/admin/store-settings.js');
  const migrationFiles = fs.readdirSync(path.join(root, 'supabase/migrations'));
  const migration = migrationFiles
    .filter(file => file.includes('flash_text_overlay'))
    .map(file => read(path.join('supabase/migrations', file)))
    .join('\n');

  assert.match(settings, /flash_text_enabled:\s*false/);
  assert.match(settings, /flash_text_lines/);
  assert.match(settings, /popup_max_per_day:\s*1/);
  assert.match(settings, /flash_text_max_per_day:\s*1/);
  assert.match(settings, /'flash_text_enabled'.*'flash_text_lines'/s);
  assert.match(adminApi, /flash_text_enabled/);
  assert.match(adminApi, /flash_text_lines/);
  assert.match(adminApi, /popup_max_per_day/);
  assert.match(adminApi, /flash_text_max_per_day/);
  assert.match(adminApi, /flash_text_enabled.*=== true/s);
  assert.match(migration, /add column if not exists flash_text_enabled boolean not null default false/i);
  assert.match(migration, /add column if not exists flash_text_lines text not null default E'Flash Sale\\n30% Off\\nToday Only\\nShop Now\\nshopmore.best'/i);
});

test('admin store settings provide a separate flash overlay activation control', () => {
  const admin = read('assets/admin-store-settings.js');
  assert.match(admin, /Enable Flash Sale rotating text/);
  assert.match(admin, /flash_text_enabled/);
  assert.match(admin, /flash_text_lines/);
  assert.match(admin, /Popup appearances per visitor per day/);
  assert.match(admin, /rotate inside the orange Flash Sale panel/);
  assert.doesNotMatch(admin, /animated full-screen messages|Flash overlay appearances per visitor per day/);
  assert.match(admin, /Save store settings/);
});

test('storefront loads the in-panel flash text only when an administrator enables it', () => {
  const settings = read('storefront-settings.js');
  const overlay = read('assets/flash-text-overlay.js');
  assert.match(settings, /payload\.settings\.flash_text_enabled/);
  assert.match(settings, /flash-text-overlay\.js/);
  assert.match(overlay, /prefers-reduced-motion/);
  assert.match(overlay, /shopmore-flash-featured/);
  assert.match(overlay, /panel\.appendChild\(overlay\)/);
  assert.match(overlay, /clearInterval/);
  assert.match(overlay, /textContent/);
  assert.doesNotMatch(overlay, /smFlashClose|position:fixed|document\.body\.appendChild/);
});


test('flash text rotates inside the lower-right of the orange Flash Sale panel without a separate banner', () => {
  const overlay = read('assets/flash-text-overlay.js');
  const styles = read('assets/flash-deals.css');
  assert.match(overlay, /document\.querySelector\('\.shopmore-flash-featured'\)/);
  assert.match(overlay, /panel\.appendChild\(overlay\)/);
  assert.match(overlay, /setInterval\(show, 3200\)/);
  assert.match(overlay, /observer\.observe\(document\.documentElement, \{ childList: true, subtree: true \}\)/);
  assert.doesNotMatch(overlay, /dailyLimit|shownToday|localStorage/);
  assert.match(overlay, /shopmore-flash-rotating-text/);
  assert.doesNotMatch(overlay, /position:fixed|document\.body\.appendChild|smFlashClose/);
  assert.match(styles, /\.shopmore-flash-rotating-text\{[^}]*position:absolute/);
  assert.match(styles, /\.shopmore-flash-rotating-text\{[^}]*right:14px[^}]*bottom:12px/);
  assert.match(styles, /max-width:48%;font-size:9px/);
});