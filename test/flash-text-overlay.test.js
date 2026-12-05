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
  assert.match(admin, /Enable flash text overlay/);
  assert.match(admin, /flash_text_enabled/);
  assert.match(admin, /flash_text_lines/);
  assert.match(admin, /Popup appearances per visitor per day/);
  assert.match(admin, /Flash overlay appearances per visitor per day/);
  assert.match(admin, /Save store settings/);
});

test('storefront loads the flash overlay only when an administrator enables it', () => {
  const settings = read('storefront-settings.js');
  const overlay = read('assets/flash-text-overlay.js');
  assert.match(settings, /payload\.settings\.flash_text_enabled/);
  assert.match(settings, /flash-text-overlay\.js/);
  assert.match(overlay, /prefers-reduced-motion/);
  assert.match(overlay, /smFlashClose/);
  assert.match(overlay, /localStorage/);
  assert.match(overlay, /flash_text_max_per_day/);
  assert.match(overlay, /clearInterval/);
  assert.match(overlay, /textContent/);
});


test('flash text overlay is a compact, non-blocking banner above the mobile navigation', () => {
  const overlay = read('assets/flash-text-overlay.js');
  assert.ok(
    overlay.includes('bottom:calc(var(--nav-h,54px) + env(safe-area-inset-bottom,0px) + 12px)'),
    'banner must sit above the mobile navigation and safe area'
  );
  assert.ok(!overlay.includes('position:fixed;inset:0'), 'flash message must not cover the full screen');
  assert.ok(overlay.includes('pointer-events:none'), 'banner must not block taps on store content');
  assert.ok(overlay.includes('overlay.textContent = message') || overlay.includes('overlay.textContent=message'));
  assert.ok(!overlay.includes('scale(5)'), 'flash message must not use oversized full-screen animation');
  assert.ok(overlay.includes('duration: 360'), 'entry animation should remain subtle');
});
