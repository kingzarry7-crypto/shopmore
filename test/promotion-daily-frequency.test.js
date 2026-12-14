const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');

test('admin configures popup frequency while Flash Sale text has no daily display cap', () => {
  const admin = read('assets/admin-store-settings.js');
  const settings = read('api/_store-settings.js');
  const api = read('api/admin/store-settings.js');
  assert.ok(admin.includes('popup_max_per_day'));
  assert.ok(!admin.includes('flash_text_max_per_day'));
  assert.ok(admin.includes('Enable Flash Sale rotating text'));
  assert.ok(settings.includes('popup_max_per_day: 1'));
  assert.ok(settings.includes('flash_text_max_per_day: 1'));
  assert.ok(api.includes('popup_max_per_day'));
  assert.ok(api.includes('flash_text_max_per_day')); // retained for backward-compatible stored settings
  assert.ok(api.includes('value < min || value > max'));
});

test('popup counts displays per local calendar day and enforces the configured cap', () => {
  const popup = read('assets/promotion-popup.js');
  assert.ok(popup.includes('popup_max_per_day'));
  assert.ok(popup.includes('shopmore-promo-popup-daily-v2-'));
  assert.ok(popup.includes('function canShow(limit)'));
  assert.ok(popup.includes('canShow(limit)'));
  assert.ok(popup.indexOf('document.body.append(overlay)') < popup.indexOf('localStorage.setItem(KEY+today()'));
  assert.ok(popup.includes('shopmore-promo-popup-daily-v2-'));
  assert.ok(popup.includes('setTimeout(()=>{if(document.visibilityState===\'visible\'&&canShow(limit))createPopup(s)'));
});

test('in-panel flash text remains available on every visit and is not suppressed by a daily cap', () => {
  const flash = read('assets/flash-text-overlay.js');
  assert.ok(flash.includes('shopmore-flash-featured'));
  assert.ok(flash.includes('panel.appendChild(overlay)'));
  assert.ok(flash.includes('setInterval(show, 3200)'));
  assert.ok(flash.includes('observer.observe(document.documentElement'));
  assert.ok(!flash.includes('flash_text_max_per_day'));
  assert.ok(!flash.includes('shopmore_flash_text_daily_'));
  assert.ok(!flash.includes('shownToday'));
});

test('daily promotion frequency migration includes flash settings and bounded limits', () => {
  const migration = fs.readdirSync(path.join(root, 'supabase/migrations')).filter(file => file.includes('promotion_daily_frequency')).map(file => read(path.join('supabase/migrations', file))).join('\n');
  assert.ok(migration.includes('add column if not exists flash_text_enabled boolean'));
  assert.ok(migration.includes('add column if not exists popup_max_per_day integer not null default 1'));
  assert.ok(migration.includes('add column if not exists flash_text_max_per_day integer not null default 1'));
  assert.ok(migration.includes('popup_max_per_day between 1 and 10'));
  assert.ok(migration.includes('flash_text_max_per_day between 1 and 10'));
});
