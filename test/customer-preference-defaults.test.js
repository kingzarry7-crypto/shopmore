const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');

test('customer preference migration fills missing keys without overwriting saved values', () => {
  const sql = read('supabase/migrations/202612010002_customer_preference_defaults.sql');

  // JSONB concatenation applies only the explicit defaults object while each
  // CASE preserves an existing non-null value, including a customer's choice.
  assert.match(sql, /preferences\s*=\s*COALESCE\(preferences, '\{\}'::jsonb\)\s*\|\|\s*jsonb_build_object/i);
  for (const key of ['orderUpdates', 'chatMessages', 'activitySharing', 'avatarSharing', 'country', 'language', 'currency']) {
    assert.match(sql, new RegExp("'" + key + "'\\s*,\\s*CASE[\\s\\S]*?preferences->'" + key + "'[\\s\\S]*?ELSE preferences->'" + key + "' END", 'i'));
  }
  assert.match(sql, /WHERE preferences IS NULL[\s\S]*?OR NOT \(preferences \? 'orderUpdates'[\s\S]*?preferences \? 'currency'\)/i);
  assert.match(sql, /ALTER COLUMN preferences SET DEFAULT/i);
});

test('profile endpoint does not silently reset customer preference choices', () => {
  const source = read('api/profile.js');
  assert.doesNotMatch(source, /updates\.preferences\s*=|body\.preferences/);
  assert.match(source, /if\(body\.full_name!==undefined\)/);
  assert.match(source, /if\(body\.marketing_opt_in!==undefined\)/);
});
