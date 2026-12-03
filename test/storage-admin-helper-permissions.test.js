const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');

test('Supabase Storage internal role can evaluate the private admin helper for image RLS', () => {
  const migration = fs.readFileSync(require.resolve('../supabase/migrations/20261203131000_grant_storage_admin_helper.sql'), 'utf8');
  assert.match(migration, /grant usage on schema private to supabase_storage_admin/i);
  assert.match(migration, /grant execute on function private\.is_admin\(\) to supabase_storage_admin/i);
});
