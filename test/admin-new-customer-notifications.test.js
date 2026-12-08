const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

test('new customer profiles create an in-app alert for every allowlisted admin', () => {
  const migration = fs.readFileSync(
    path.join(__dirname, '../supabase/migrations/20261126103604_admin_new_customer_notifications.sql'),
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

test('homepage hero uses gadget-focused advertising copy and product-linked campaign slides', () => {
  const html = fs.readFileSync(path.join(__dirname, '../index.html'), 'utf8');
  assert.match(html, /function gadgetAdvertisingHeroMarkup\(source\)/);
  assert.match(html, /Phones made for your everyday/);
  assert.match(html, /Sound better\. Go further\./);
  assert.match(html, /Smart upgrades\. Better days\./);
  assert.match(html, /Shop gadgets/);
  assert.match(html, /GADGET SPOTLIGHT/);
  assert.match(html, /ACTIVE GADGET OFFER/);
  assert.match(html, /flashDealCampaign\(p\)/);
});
