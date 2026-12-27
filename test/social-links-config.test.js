const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');

test('footer renders social icons only for configured profile URLs', () => {
  const html = fs.readFileSync('index.html', 'utf8');
  const start = html.indexOf('function loadFooterSocialLinks()');
  const end = html.indexOf('\nfunction shell(', start);
  assert.ok(start >= 0 && end > start, 'footer social renderer exists');
  const renderer = html.slice(start, end);
  assert.ok(renderer.includes("if(!/^https:\\/\\//i.test(url))return;"));
  assert.ok(renderer.includes("document.createElement('a')"));
  assert.ok(renderer.includes('current.hidden=current.childElementCount===0'));
  assert.ok(renderer.includes('holder.hidden=true'));
  assert.ok(!renderer.includes("document.createElement(url?'a':'span')"));
  assert.ok(!html.includes('shopmore-social-icons-always-visible'));
  assert.ok(!html.includes('shopmore-tiktok-logo-visibility'));
  assert.ok(!html.includes('footer-social-link-static'));
});

test('LinkedIn profile URL is editable in admin and included in public settings', () => {
  const admin = fs.readFileSync('admin-store-settings.js', 'utf8');
  const settings = fs.readFileSync('api/_store-settings.js', 'utf8');
  const handler = fs.readFileSync('api/admin/store-settings.js', 'utf8');
  const migration = fs.readFileSync('supabase/migrations/20261205140022_20261205120000_linkedin_social_profile_setting.sql', 'utf8');
  const newSocialMigration = fs.readFileSync('supabase/migrations/20261225090000_social_facebook_youtube_settings.sql', 'utf8');
  const html = fs.readFileSync('index.html', 'utf8');
  assert.ok(admin.includes("['social_linkedin_url', 'LinkedIn profile URL', 'url']"));
  assert.ok(admin.includes('Facebook, Instagram, X, YouTube, TikTok and LinkedIn'));
  assert.ok(settings.includes("social_linkedin_url: ''"));
  assert.ok(settings.includes("'social_linkedin_url'"));
  assert.ok(handler.includes("social_linkedin_url: ['linkedin.com']"));
  assert.ok(migration.includes('add column if not exists social_linkedin_url text not null default'));
  assert.ok(newSocialMigration.includes('add column if not exists social_facebook_url text not null default'));
  assert.ok(newSocialMigration.includes('add column if not exists social_youtube_url text not null default'));
  assert.ok(/\{key:'social_linkedin_url',[^}]*label:'LinkedIn'/.test(html));
  assert.ok(html.includes("key:'social_facebook_url',label:'Facebook'"));
  assert.ok(html.includes("key:'social_youtube_url',label:'YouTube'"));
});

test('unconfigured social settings remain empty by default', () => {
  const { normalizeStoreSettings } = require('../api/_store-settings');
  const settings = normalizeStoreSettings(null);
  for (const key of ['social_tiktok_url','social_instagram_url','social_x_url','social_linkedin_url','social_facebook_url','social_youtube_url']) {
    assert.equal(settings[key], '');
  }
});
