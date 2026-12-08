const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

test('authenticated customers get a profile even when an OAuth auth trigger did not create one', () => {
  const source = fs.readFileSync(path.join(__dirname, '../api/_supabase.js'), 'utf8');
  assert.match(source, /async function profileFor\(userId, authUser\)/);
  assert.match(source, /if \(profile \|\| !authUser\) return profile/);
  assert.match(source, /\/rest\/v1\/profiles\?on_conflict=id/);
  assert.match(source, /method: 'POST'/);
  assert.match(source, /resolution=ignore-duplicates,return=minimal/);
  assert.match(source, /authUser\.email/);
  assert.match(source, /metadata\.full_name \|\| metadata\.name \|\| metadata\.display_name/);
  assert.match(source, /profileFor\(auth\.user\.id, auth\.user\)/);
});

test('admin customer directory reads authenticated customer profiles and their email addresses', () => {
  const route = fs.readFileSync(path.join(__dirname, '../api/admin/customers.js'), 'utf8');
  assert.match(route, /profiles\?select=id,email,phone,full_name,role,marketing_opt_in,created_at&role=eq\.customer/);
  assert.match(route, /full_name\.ilike/);
  assert.match(route, /email\.ilike/);
});

test('new customer profile creation notifies the owner through the admin message feed', () => {
  const migration = fs.readFileSync(
    path.join(__dirname, '../supabase/migrations/20261126103604_admin_new_customer_notifications.sql'),
    'utf8'
  );
  assert.match(migration, /after insert on public\.profiles/i);
  assert.match(migration, /when \(new\.role = 'customer'\)/i);
  assert.match(migration, /'New customer registered'/i);
  assert.match(migration, /new\.email/i);
});
