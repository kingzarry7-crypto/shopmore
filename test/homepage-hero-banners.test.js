const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');

test('homepage hero management is wired through the public and admin API routes', () => {
  const server = read('server.js');
  assert.ok(server.includes("'/api/hero-banners': './api/hero-banners.js'"));
  assert.ok(server.includes("'/api/admin/hero-banners': './api/admin/hero-banners.js'"));
  const admin = read('admin.html');
  assert.ok(admin.includes('data-tab="hero-banners"'));
  assert.ok(admin.includes('function heroBannersView'));
  assert.ok(admin.indexOf('function renderTab') < admin.indexOf('function heroBannersView'), 'manager initialises after dashboard helpers but before user interaction');
  assert.ok(!admin.includes('admin-hero-banners.js?v='));
  assert.ok(read('index.html').includes('homepage-hero-banners.js'));
});

test('hero banner management requires an administrator and validates editable content', () => {
  const api = read('api/admin/hero-banners.js');
  assert.ok(api.includes('requireAdmin(req, res)'));
  assert.ok(api.includes('A desktop banner image is required'));
  assert.ok(api.includes('must be a secure https URL or site-relative path'));
  assert.ok(api.includes("req.method === 'DELETE'"));
  assert.ok(api.includes("req.method === 'PATCH'"));
});

test('hero banner migration protects admin writes and only publishes active scheduled banners', () => {
  const sql = read('supabase/migrations/20261203120000_homepage_hero_banners.sql');
  assert.ok(/enable row level security/i.test(sql));
  assert.ok(sql.includes('public.is_admin()'));
  assert.ok(sql.includes('active = true'));
  assert.ok(sql.includes('starts_at is null or starts_at <= now()'));
  assert.ok(sql.includes('ends_at is null or ends_at > now()'));
  assert.ok(sql.includes("bucket_id = 'hero-banners' and public.is_admin()"));
  assert.ok(/grant select on public\.homepage_hero_banners to anon, authenticated, service_role/i.test(sql));
});

test('public homepage uses published banners and preserves the existing carousel if the API is unavailable', () => {
  const script = read('assets/homepage-hero-banners.js');
  assert.ok(script.includes("fetch('/api/hero-banners'"));
  assert.ok(script.includes('banners.length'));
  assert.ok(script.includes('if (!banners.length) return;'));
  assert.ok(!script.includes("section.remove()"), 'an empty manager must not remove the legacy hero section');
  assert.ok(script.includes('Keep the existing built-in carousel as a resilient fallback'));
  assert.ok(script.includes('5500'));
});

test('Homepage heroes manager is inline and tab taps invoke it without a separate script request', () => {
  const admin = read('admin.html');
  assert.ok(admin.includes("document.addEventListener('click',function(event)"));
  assert.ok(admin.includes("closest('.tab[data-tab]')"));
  assert.ok(admin.includes("window.heroBannersView==='function'"));
  assert.ok(admin.includes("window.loadHeroBanners==='function'"));
  assert.ok(admin.includes('function heroBannersView'));
  assert.ok(!admin.includes('hero-manager-retry'));
  assert.ok(!admin.includes('admin-hero-banners.js?v='));
});

test('hero manager preserves the admin session and intercepts form submission before navigation', () => {
  const admin = read('admin.html');
  assert.ok(admin.includes("event.stopImmediatePropagation(); save(event);"));
  assert.ok(admin.includes("var form = event.target, button = form && form.querySelector('[type=submit]');"), 'submit handler must read the form from event.target, not the document listener currentTarget');
  assert.ok(admin.includes("addEventListener('submit', function (event)"));
  assert.ok(admin.includes("await sb.auth.getSession()"));
  assert.ok(admin.includes('Your admin session is no longer available.'));
  assert.ok(admin.includes('id="hero-save-status"'));
  assert.ok(admin.includes('aria-live="polite"'));
});

test('legacy homepage heroes are restored to the admin manager without overwriting existing banners', () => {
  const sql = read('supabase/migrations/20261203130000_restore_legacy_homepage_heroes.sql');
  assert.equal((sql.match(/https:\/\/images\.unsplash\.com\/photo-/g) || []).length, 6);
  assert.ok(sql.includes('where not exists'));
  assert.ok(sql.includes('existing.title = legacy.title and existing.image_url = legacy.image_url'));
  assert.ok(!/delete from|update public\.homepage_hero_banners/i.test(sql));
});


test('hero save does not redirect the dashboard on unrelated or empty Supabase auth events', () => {
  const admin = read('admin.html');
  assert.ok(admin.includes("sb.auth.onAuthStateChange((event,session)=>{if(event==='SIGNED_OUT'){showAuth();return;}if(event==='PASSWORD_RECOVERY'){showPasswordReset();return;}if(event==='SIGNED_IN'&&session&&!passwordRecoveryMode){const accessToken=session.access_token;setTimeout(()=>checkAdmin(accessToken),0);}})"), 'auth events must defer admin checks and allow recovery links to set a password');
  assert.ok(!admin.includes("sb.auth.onAuthStateChange((_e,s)=>{if(s)checkAdmin(s.access_token);else showAuth()})"));
});

test('hero manager handles direct Save button taps and prevents duplicate submissions', () => {
  const admin = read('admin.html');
  const start = admin.indexOf('function bind() {', admin.indexOf('async function save(event)'));
  const end = admin.indexOf('window.heroBannersView', start);
  const bind = admin.slice(start, end);
  assert.ok(bind.includes("target.closest('#hero-banner-form [type=\"submit\"]')"), 'direct button taps must trigger the save path as a fallback');
  assert.ok(bind.includes("event.preventDefault();") && bind.includes("save({ preventDefault: function () {}, target: form });"));
  assert.ok(admin.includes("form.dataset.heroSaving === 'true'"), 'ignore duplicate submit/click events while a save is in progress');
  assert.ok(admin.includes("form.dataset.heroSaving = 'false'"), 'always release the in-flight guard after save completes');
});

test('hero save starts by preventing native form navigation and keeps errors in the form', () => {
  const admin = read('admin.html');
  const start = admin.indexOf('async function save(event)');
  const end = admin.indexOf('function bind()', start);
  const save = admin.slice(start, end);
  assert.ok(save.includes('event.preventDefault()'));
  assert.ok(save.includes("showStatus('Preparing your banner…')"), 'visible feedback must appear before waiting for the Supabase session');
  assert.ok(save.includes("button.textContent = 'Preparing banner…'"), 'the save button must respond immediately');
  assert.ok(save.includes("fetch('/api/admin/hero-banners'"), 'save should submit with the captured admin session instead of re-reading it through the generic API helper');
  assert.ok(save.includes('finally {') && save.includes("button.textContent = originalLabel;"), 'the save button must always be restored');
  assert.ok(save.includes("Your admin session expired while the image was uploading"), 'an expired session must preserve the form and explain the failure');
});
