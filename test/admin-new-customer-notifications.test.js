const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

test('new customer profiles create an in-app alert for every allowlisted admin', () => {
  const migration = fs.readFileSync(
    path.join(__dirname, '../supabase/migrations/20261126090000_admin_new_customer_notifications.sql'),
    'utf8'
  );

  assert.match(migration, /create schema if not exists private/i);
  assert.match(migration, /create or replace function private\.notify_admin_new_customer\(\)/i);
  assert.match(migration, /security definer/i);
  assert.match(migration, /from public\.admin_allowlist as allowlist/i);
  assert.match(migration, /insert into public\.messages \(user_id, title, body, created_by\)/i);
  assert.match(migration, /'New customer registered'/i);
  assert.match(migration, /new\.full_name/i);
  assert.match(migration, /new\.email/i);
  assert.match(migration, /new\.phone/i);
  assert.match(migration, /after insert on public\.profiles/i);
  assert.match(migration, /when \(new\.role = 'customer'\)/i);
  assert.match(migration, /revoke all on function private\.notify_admin_new_customer\(\) from public, anon, authenticated/i);
});

test('the first two homepage hero slides use the refreshed ShopMore messaging', () => {
  const html = fs.readFileSync(path.join(__dirname, '../index.html'), 'utf8');
  assert.match(html, /Everything You Need\. One Easy Shop\./);
  assert.match(html, /Discover everyday essentials, fresh styles and useful finds/);
  assert.match(html, /ONE EASY SHOP/);
  assert.match(html, /Discover More\.<br>Love Every <b>Find\.<\/b>/);
  assert.match(html, /Shop fresh picks across fashion, technology, home and everyday living/);
  assert.match(html, /FRESH FINDS/);
});
