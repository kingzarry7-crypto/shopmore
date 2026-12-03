const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');

test('homepage hero management is wired through the public and admin API routes', () => {
  const server = read('server.js');
  assert.match(server, /'\\/api\\/hero-banners': '\\.\\/api\\/hero-banners\\.js'/);
  assert.match(server, /'\\/api\\/admin\\/hero-banners': '\\.\\/api\\/admin\\/hero-banners\\.js'/);
  const admin = read('admin.html');
  assert.match(admin, /data-tab="hero-banners"/);
  assert.match(admin, /function heroBannersView/);
  assert.ok(admin.indexOf('function heroBannersView') < admin.indexOf('function renderTab'), 'hero manager must initialise before dashboard bootstrap');
  assert.doesNotMatch(admin, /admin-hero-banners\\.js\\?v=/);
  assert.match(read('index.html'), /homepage-hero-banners\\.js/);
});

test('hero banner management requires an administrator and validates editable content', () => {
  const api = read('api/admin/hero-banners.js');
  assert.match(api, /requireAdmin\\(req, res\\)/);
  assert.match(api, /A desktop banner image is required/);
  assert.match(api, /must be a secure https URL or site-relative path/);
  assert.match(api, /req\\.method === 'DELETE'/);
  assert.match(api, /req\\.method === 'PATCH'/);
});

test('hero banner migration protects admin writes and only publishes active scheduled banners', () => {
  const sql = read('supabase/migrations/20261203120000_homepage_hero_banners.sql');
  assert.match(sql, /enable row level security/i);
  assert.match(sql, /public\\.is_admin\\(\\)/);
  assert.match(sql, /active = true/);
  assert.match(sql, /starts_at is null or starts_at <= now\\(\\)/);
  assert.match(sql, /ends_at is null or ends_at > now\\(\\)/);
  assert.match(sql, /bucket_id = 'hero-banners' and public\\.is_admin\\(\\)/);
  assert.match(sql, /grant select on public\\.homepage_hero_banners to anon, authenticated, service_role/i);
});

test('public homepage uses published banners and preserves the existing carousel if the API is unavailable', () => {
  const script = read('assets/homepage-hero-banners.js');
  assert.match(script, /fetch\\('\\/api\\/hero-banners'/);
  assert.match(script, /banners\\.length/);
  assert.match(script, /Keep the existing built-in carousel as a resilient fallback/);
  assert.match(script, /5500/);
});

test('Homepage heroes manager is inline and tab taps invoke it without a separate script request', () => {
  const admin = read('admin.html');
  assert.match(admin, /document\\.addEventListener\\('click',function\\(event\\)/);
  assert.match(admin, /closest\\('\\.tab\\[data-tab\\]'\\)/);
  assert.match(admin, /window\\.heroBannersView==='function'/);
  assert.match(admin, /window\\.loadHeroBanners==='function'/);
  assert.match(admin, /function heroBannersView/);
  assert.doesNotMatch(admin, /hero-manager-retry/);
  assert.doesNotMatch(admin, /admin-hero-banners\\.js\\?v=/);
});
