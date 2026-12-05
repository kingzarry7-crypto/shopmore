const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');

test('admin can configure daily appearance limits for popup and flash overlay', () => {
  const admin = read('assets/admin-store-settings.js');
  const settings = read('api/_store-settings.js');
  const api = read('api/admin/store-settings.js');
  assert.match(admin, /popup_max_per_day/);
  assert.match(admin, /flash_text_max_per_day/);
  assert.match(settings, /popup_max_per_day:\\s*1/);
  assert.match(settings, /flash_text_max_per_day:\\s*1/);
  assert.match(api, /popup_max_per_day/);
  assert.match(api, /flash_text_max_per_day/);
  assert.match(api, /value < min \\|\\| value > max/);
});

test('popup counts displays per local calendar day and enforces the configured cap', () => {
  const popup = read('assets/promotion-popup.js');
  assert.match(popup, /popup_max_per_day/);
  assert.match(popup, /shopmore-promo-popup-daily-/);
  assert.match(popup, /function canShow\\(limit\\)/);
  assert.match(popup, /canShow\\(limit\\)\\)createPopup/);
});

test('flash overlay counts displays per local calendar day and enforces its configured cap', () => {
  const flash = read('assets/flash-text-overlay.js');
  assert.match(flash, /flash_text_max_per_day/);
  assert.match(flash, /shopmore_flash_text_daily_/);
  assert.match(flash, /shownToday\\(\\) >= dailyLimit/);
  assert.doesNotMatch(flash, /shopmore_flash_text_dismissed/);
});

test('daily promotion frequency migration includes flash settings and bounded limits', () => {
  const migration = fs.readdirSync(path.join(root, 'supabase/migrations')).filter(file => file.includes('promotion_daily_frequency')).map(file => read(path.join('supabase/migrations', file))).join('\\n');
  assert.match(migration, /add column if not exists flash_text_enabled boolean/i);
  assert.match(migration, /add column if not exists popup_max_per_day integer not null default 1/i);
  assert.match(migration, /add column if not exists flash_text_max_per_day integer not null default 1/i);
  assert.match(migration, /popup_max_per_day between 1 and 10/i);
  assert.match(migration, /flash_text_max_per_day between 1 and 10/i);
});
