const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');

test('homepage hero policies use the private admin helper after helper lockdown', () => {
  const migration = fs.readFileSync(require.resolve('../supabase/migrations/20261203130000_fix_homepage_hero_admin_helper.sql'), 'utf8');
  assert.match(migration, /grant usage on schema private to authenticated/i);
  assert.match(migration, /grant execute on function private\.is_admin\(\) to authenticated/i);
  assert.match(migration, /homepage_hero_admin_all[\s\S]*private\.is_admin\(\)/i);
  assert.match(migration, /hero_banners_admin_insert[\s\S]*private\.is_admin\(\)/i);
  assert.match(migration, /hero_banners_admin_update[\s\S]*private\.is_admin\(\)/i);
  assert.match(migration, /hero_banners_admin_delete[\s\S]*private\.is_admin\(\)/i);
  const policySql = migration.replace(/^--.*$/gm, '');
  assert.doesNotMatch(policySql, /public\\.is_admin\\(\\)|using \\(is_admin\\(\\)\\)/i);
});
